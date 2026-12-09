package app.payplan.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.locale.LocaleController
import app.payplan.app.lock.AppLock
import app.payplan.app.lock.Authenticator
import app.payplan.core.data.auth.AuthRejected
import app.payplan.core.data.auth.AuthUnavailable
import app.payplan.core.data.auth.SessionStore
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import javax.inject.Inject

/** What the app shows at the top level. */
sealed interface AppState {
    /** Opening the encrypted database. */
    data object Loading : AppState

    /**
     * The data cannot be read or written right now: a lost or unreadable key
     * (ADR-0005), a SQLCipher error or a full disk. Some causes are temporary
     * (a busy Keystore), so the user can try again.
     */
    data object DataUnavailable : AppState

    /** First open: no profile yet (FR-4). [shown] is the language on screen, if the app has one. */
    data class ChooseLanguage(
        val shown: AppLanguage?,
    ) : AppState

    /** Onboarding not finished (M3): the stored step is shown, so a restart resumes there. */
    data class Onboarding(
        val step: OnboardingStep,
        val appLockEnabled: Boolean = false,
    ) : AppState

    /** App lock on and not yet unlocked (FR-3): nothing else is shown. See [withLock]. */
    data object Locked : AppState

    data class Ready(
        val language: AppLanguage,
        val appLockEnabled: Boolean = false,
        /** FR-1: an account is only for backup, restore and paid features; Settings offers it. */
        val signedIn: Boolean = false,
        val accountProvider: String? = null,
        val maskedPhone: String? = null,
        val logoutFailed: Boolean = false,
    ) : AppState
}

/**
 * What to show: this state, or the lock screen in front of it. The lock only
 * applies while the phone has a screen lock ([lockAvailable]): a user who
 * removed it would otherwise be shut out for good, and removing it already
 * needed the phone's own PIN.
 */
fun AppState.withLock(
    locked: Boolean,
    lockAvailable: Boolean,
): AppState {
    val needsUnlock = locked && lockAvailable
    return if (lockEnabled && needsUnlock) AppState.Locked else this
}

/**
 * Whether the user turned the app lock on, for every screen that can show
 * money: onboarding shows incomes too, not only Home (FR-3, ADR-0002 T-3).
 */
val AppState.lockEnabled: Boolean
    get() =
        when (this) {
            is AppState.Ready -> appLockEnabled
            is AppState.Onboarding -> appLockEnabled
            else -> false
        }

@HiltViewModel
@OptIn(ExperimentalCoroutinesApi::class)
class AppViewModel
    @Inject
    constructor(
        private val profiles: ProfileRepository,
        private val sessions: SessionStore,
        private val locales: LocaleController,
        private val appLock: AppLock,
        /** The phone's unlock prompt; the screen calls it with its activity. */
        val authenticator: Authenticator,
    ) : ViewModel() {
        private val attempt = MutableStateFlow(0)
        private val writeFailed = MutableStateFlow(false)
        private val logoutFailed = MutableStateFlow(false)

        /** Language writes run one at a time, in tap order, so the last tap is stored last. */
        private val writes = Mutex()

        /** The latest profile read, for [onScreenShown]. */
        private var latest: Profile? = null

        val state: StateFlow<AppState> =
            attempt
                .flatMapLatest { observeProfile() }
                .combine(writeFailed) { state, failed -> if (failed) AppState.DataUnavailable else state }
                .combine(
                    logoutFailed,
                ) { state, failed -> if (state is AppState.Ready) state.copy(logoutFailed = failed) else state }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), AppState.Loading)

        private fun observeProfile(): Flow<AppState> =
            profiles
                .observe()
                .onEach { profile ->
                    latest = profile
                    profile?.let { syncLanguage(it) }
                }.combine(sessions.observe()) { profile, session ->
                    // FR-1: the app is used without an account. A session only unlocks
                    // backup, restore and paid features, so it never gates a screen.
                    when {
                        profile == null -> AppState.ChooseLanguage(locales.current())
                        profile.onboardingStep != OnboardingStep.Done ->
                            AppState.Onboarding(profile.onboardingStep, profile.appLockEnabled)
                        else ->
                            AppState.Ready(
                                profile.language,
                                profile.appLockEnabled,
                                signedIn = session != null,
                                accountProvider = session?.provider,
                                maskedPhone = session?.phone?.masked(),
                            )
                    }
                }.catch { e -> if (e.isStorageFailure()) emit(AppState.DataUnavailable) else throw e }

        /**
         * First open and Settings. The screen language changes first and the
         * profile follows, so [syncLanguage] never sees the old language as newer.
         */
        fun chooseLanguage(language: AppLanguage) {
            locales.apply(language)
            viewModelScope.launch { save(language) }
        }

        /**
         * Whether the lock needs unlocking right now. A hot flow the screen reads
         * directly: it changes in `onStart`, before the next frame, and does not
         * wait for the database to emit again.
         */
        val locked: StateFlow<Boolean> = appLock.locked

        /** Call after the user passed the unlock prompt. */
        fun unlock() = appLock.unlock()

        /**
         * Turns the app lock on or off. The screen must have asked for unlock
         * first (FR-3: turning it off needs unlock); turning it on also proves
         * the phone's unlock works before the app relies on it.
         */
        fun setAppLock(enabled: Boolean) {
            if (enabled) appLock.unlock() // just proved it is the user
            viewModelScope.launch { guarded { profiles.setAppLock(enabled) } }
        }

        /** Ends the session on this phone. The app keeps working; backup stops (FR-1). */
        fun signOut() {
            logoutFailed.value = false
            viewModelScope.launch {
                try {
                    guarded { sessions.end() }
                } catch (_: AuthUnavailable) {
                    logoutFailed.value = true
                } catch (_: AuthRejected) {
                    logoutFailed.value = true
                }
            }
        }

        /** Opens the database again after [AppState.DataUnavailable]. */
        fun retry() {
            writeFailed.value = false
            attempt.update { it + 1 }
        }

        /**
         * Call whenever the screen is (re)created. A language changed in the
         * phone's settings recreates the screen but does not change the profile,
         * so the profile would not emit and [syncLanguage] would not run.
         */
        fun onScreenShown() {
            val profile = latest ?: return
            viewModelScope.launch { syncLanguage(profile) }
        }

        /**
         * The profile and Android's per-app language can disagree: on Android
         * 13+ the user can change it in the phone's settings (that choice is
         * newer, so the profile follows), and the app language is empty after
         * the user resets it to the phone's language (the profile's choice is
         * shown again, because the phone's language may be one we do not ship).
         */
        private suspend fun syncLanguage(profile: Profile) {
            val shown = locales.current()
            when {
                shown == null -> locales.apply(profile.language)
                shown != profile.language -> save(shown)
            }
        }

        private suspend fun save(language: AppLanguage) {
            writes.withLock { guarded { profiles.setLanguage(language) } }
        }

        /** Runs a write; a storage failure shows [AppState.DataUnavailable] instead of crashing. */
        private suspend fun guarded(write: suspend () -> Unit) {
            runCatching { write() }.onFailure { e ->
                if (!e.isStorageFailure()) throw e
                writeFailed.value = true
            }
        }

        private companion object {
            const val STOP_TIMEOUT_MS = 5_000L
        }
    }
