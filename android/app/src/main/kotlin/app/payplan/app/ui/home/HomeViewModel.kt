package app.payplan.app.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.ProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import javax.inject.Inject

/** What onboarding left open (FR-79), in onboarding order. Each opens its step. */
enum class SetupItem(
    val step: OnboardingStep,
) {
    AboutYou(OnboardingStep.AboutYou),
    FixedCosts(OnboardingStep.FixedCosts),
    Goals(OnboardingStep.Goals),
}

data class HomeUiState(
    val finishSetup: List<SetupItem> = emptyList(),
)

/** Home until the plan screens arrive (M4–M5): today, the "Finish setup" list. */
@HiltViewModel
class HomeViewModel
    @Inject
    constructor(
        private val profiles: ProfileRepository,
        inputs: PlanInputsRepository,
    ) : ViewModel() {
        val state: StateFlow<HomeUiState> =
            combine(profiles.observe(), inputs.fixedCosts(), inputs.goals()) { profile, costs, goals ->
                HomeUiState(
                    buildList {
                        if (profile != null &&
                            profile.ageBand == null &&
                            profile.occupation == null
                        ) {
                            add(SetupItem.AboutYou)
                        }
                        // "I have no fixed costs" is an answer (Q-L), not something left open.
                        if (profile != null && costs.isEmpty() && !profile.noFixedCosts) add(SetupItem.FixedCosts)
                        if (goals.isEmpty()) add(SetupItem.Goals)
                    },
                )
            }.catch { e -> if (e.isStorageFailure()) emit(HomeUiState()) else throw e }
                .stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), HomeUiState())

        /** Reopens onboarding at [item]'s step; the user walks forward to Home from there. */
        fun open(item: SetupItem) {
            viewModelScope.launch {
                runCatching { profiles.setOnboardingStep(item.step) }.onFailure { e ->
                    if (!e.isStorageFailure()) throw e
                }
            }
        }

        private companion object {
            const val STOP_TIMEOUT_MS = 5_000L
        }
    }
