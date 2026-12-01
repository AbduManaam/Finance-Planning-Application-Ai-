package app.payplan.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.locale.LocaleController
import app.payplan.core.data.auth.SessionStore
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.profile.AppLanguage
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

    /** Language chosen, nobody signed in (FR-1). */
    data object SignIn : AppState

    data class Ready(
        val language: AppLanguage,
    ) : AppState
}

@HiltViewModel
@OptIn(ExperimentalCoroutinesApi::class)
class AppViewModel
    @Inject
    constructor(
        private val profiles: ProfileRepository,
        private val sessions: SessionStore,
        private val locales: LocaleController,
    ) : ViewModel() {
        private val attempt = MutableStateFlow(0)
        private val writeFailed = MutableStateFlow(false)

        /** Language writes run one at a time, in tap order, so the last tap is stored last. */
        private val writes = Mutex()

        /** The latest profile read, for [onScreenShown]. */
        private var latest: Profile? = null

        val state: StateFlow<AppState> =
            attempt
                .flatMapLatest { observeProfile() }
                .combine(writeFailed) { state, failed -> if (failed) AppState.DataUnavailable else state }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), AppState.Loading)

        private fun observeProfile(): Flow<AppState> =
            profiles
                .observe()
                .onEach { profile ->
                    latest = profile
                    profile?.let { syncLanguage(it) }
                }.combine(sessions.observe()) { profile, session ->
                    when {
                        profile == null -> AppState.ChooseLanguage(locales.current())
                        session == null -> AppState.SignIn
                        else -> AppState.Ready(profile.language)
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

        /** Ends the session on this phone; the sign-in screen follows. */
        fun signOut() {
            viewModelScope.launch { guarded { sessions.end() } }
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
