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

        fun chooseAgeBand(band: AgeBand) = _state.update { it.copy(ageBand = band, under18 = false) }

        fun chooseUnder18() = _state.update { it.copy(ageBand = null, under18 = true) }

        fun chooseOccupation(occupation: Occupation) = _state.update { it.copy(occupation = occupation) }

        fun next() {
            val current = _state.value
            if (!current.canContinue) return
            save(current.ageBand, current.occupation)
        }

        /** FR-79: nothing is stored; the rule suggestion uses "other" and Home lists it in Finish setup. */
        fun skip() {
            if (_state.value.under18) return
            save(ageBand = null, occupation = null)
        }

        private fun save(
            ageBand: AgeBand?,
            occupation: Occupation?,
        ) {
            viewModelScope.launch {
                runCatching {
                    profiles.setAboutYou(ageBand, occupation)
                    profiles.setOnboardingStep(OnboardingStep.Income)
                }.onFailure { e ->
                    if (!e.isStorageFailure()) throw e
                    _state.update { it.copy(saveFailed = true) }
                }
            }
        }
    }
