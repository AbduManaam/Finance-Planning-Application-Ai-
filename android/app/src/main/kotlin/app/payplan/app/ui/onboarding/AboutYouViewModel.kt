package app.payplan.app.ui.onboarding

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.ProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

data class AboutYouState(
    val ageBand: AgeBand? = null,
    /** Q-I: PayPlan is 18+ in v1. Shown as a message; nothing is saved. */
    val under18: Boolean = false,
    val occupation: Occupation? = null,
    val saveFailed: Boolean = false,
) {
    val canContinue get() = !under18 && (ageBand != null || occupation != null)
}

/** FR-6: age band and occupation, used only to suggest a rule. Skippable (FR-79). */
@HiltViewModel
class AboutYouViewModel
    @Inject
    constructor(
        private val profiles: ProfileRepository,
    ) : ViewModel() {
        private val _state = MutableStateFlow(AboutYouState())
        val state: StateFlow<AboutYouState> = _state.asStateFlow()

        init {
            // Coming Back from Income shows the answers already given.
            viewModelScope.launch {
                runCatching { profiles.observe().first() }
                    .onSuccess { profile ->
                        if (profile != null) {
                            // Only an untouched screen: a tap that came first wins.
                            _state.update {
                                if (it ==
                                    AboutYouState()
                                ) {
                                    it.copy(ageBand = profile.ageBand, occupation = profile.occupation)
                                } else {
                                    it
                                }
                            }
                        }
                    }.onFailure { e -> if (!e.isStorageFailure()) throw e }
            }
        }

        fun chooseAgeBand(band: AgeBand) = _state.update { it.copy(ageBand = band, under18 = false) }

        fun chooseUnder18() = _state.update { it.copy(ageBand = null, under18 = true) }

        fun chooseOccupation(occupation: Occupation) = _state.update { it.copy(occupation = occupation) }

        fun next() {
            val current = _state.value
            if (!current.canContinue) return
            save(current.ageBand, current.occupation)
        }

        /**
         * FR-79: moves on without storing this screen's choices. Answers saved
         * earlier (the user came Back) are kept, not erased. With none, the
         * rule suggestion uses "other" and Home lists it in Finish setup.
         */
        fun skip() {
            if (_state.value.under18) return
            write { profiles.setOnboardingStep(OnboardingStep.Income) }
        }

        private fun save(
            ageBand: AgeBand?,
            occupation: Occupation?,
        ) = write {
            profiles.setAboutYou(ageBand, occupation)
            profiles.setOnboardingStep(OnboardingStep.Income)
        }

        private fun write(block: suspend () -> Unit) {
            _state.update { it.copy(saveFailed = false) }
            viewModelScope.launch {
                runCatching { block() }.onFailure { e ->
                    if (!e.isStorageFailure()) throw e
                    _state.update { it.copy(saveFailed = true) }
                }
            }
        }
    }
