package app.payplan.app

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.locale.LocaleController
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.security.DatabaseKeyUnavailable
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

/** What the app shows at the top level. */
sealed interface AppState {
    /** Opening the encrypted database. */
    data object Loading : AppState

    /** The database key is gone (ADR-0005); the data cannot be read on this phone. */
    data object DataUnavailable : AppState

    /** First open: no profile yet (FR-4). */
    data object ChooseLanguage : AppState

    data class Ready(
        val language: AppLanguage,
    ) : AppState
}

@HiltViewModel
class AppViewModel
    @Inject
    constructor(
        private val profiles: ProfileRepository,
        private val locales: LocaleController,
    ) : ViewModel() {
        val state: StateFlow<AppState> =
            profiles
                .observe()
                .onEach { profile -> profile?.let { syncLanguage(it) } }
                .map { profile -> if (profile == null) AppState.ChooseLanguage else AppState.Ready(profile.language) }
                .catch { e -> if (e is DatabaseKeyUnavailable) emit(AppState.DataUnavailable) else throw e }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), AppState.Loading)

        /**
         * First open and Settings. The screen language changes first and the
         * profile follows, so [syncLanguage] never sees the old language as newer.
         */
        fun chooseLanguage(language: AppLanguage) {
            locales.apply(language)
            viewModelScope.launch { profiles.setLanguage(language) }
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
                shown != profile.language -> profiles.setLanguage(shown)
            }
        }

        private companion object {
            const val STOP_TIMEOUT_MS = 5_000L
        }
    }
