package app.payplan.app.ui.onboarding

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.plan.FixedCostMath
import app.payplan.app.plan.SetAside
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.ProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The add/edit form, as typed. [id] 0 means a new cost; [preset] null means custom. */
data class FixedCostForm(
    val id: Long = 0,
    val preset: FixedCostPreset? = null,
    val name: String = "",
    val amount: String = "",
    val dueDay: String = "",
    val repeatMonths: Int = 1,
    /** Null: the income that pays the fixed costs (FR-9) pays this one too. */
    val paidFromIncomeId: Long? = null,
    val problems: List<InputProblem> = emptyList(),
)

data class FixedCostsUiState(
    val costs: List<FixedCost> = emptyList(),
    val incomes: List<IncomeSource> = emptyList(),
    /** From the engine (FR-12), always for exactly [costs]; null when it could not be worked out. */
    val setAside: SetAside? = null,
    val form: FixedCostForm? = null,
    val saveFailed: Boolean = false,
) {
    /** The engine refused the costs (a bug); shown instead of silently hiding the total. */
    val setAsideFailed get() = costs.isNotEmpty() && setAside == null

    val canContinue get() = costs.isNotEmpty() && form == null

    /** Q-L option B: offered instead of Skip, only while there is nothing to keep. */
    val canSayNone get() = costs.isEmpty() && form == null
}

/** Onboarding step 3: fixed costs (FR-10, FR-11, FR-12). Not skippable; "I have none" instead (Q-L). */
@HiltViewModel
@OptIn(ExperimentalCoroutinesApi::class)
class FixedCostsViewModel
    @Inject
    constructor(
        private val inputs: PlanInputsRepository,
        private val profiles: ProfileRepository,
        private val math: FixedCostMath,
    ) : ViewModel() {
        private val form = MutableStateFlow<FixedCostForm?>(null)
        private val saveFailed = MutableStateFlow(false)
        private val setAside = inputs.fixedCosts().mapLatest { math.setAside(it) }

        val state: StateFlow<FixedCostsUiState> =
            combine(
                inputs.fixedCosts(),
                inputs.incomes(),
                setAside,
                form,
                saveFailed,
            ) { costs, incomes, aside, form, failed ->
                FixedCostsUiState(costs, incomes, aside, form, failed)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), FixedCostsUiState())

        /** FR-10: a preset opens the form with its name; null opens a custom cost; [cost] edits. */
        fun openForm(
            preset: FixedCostPreset? = null,
            cost: FixedCost? = null,
        ) {
            form.value =
                cost?.let {
                    FixedCostForm(
                        id = it.id,
                        preset = it.preset,
                        name = it.name,
                        amount = Rupees.toInput(it.amountPaise),
                        dueDay = it.dueDay.toString(),
                        repeatMonths = it.repeatMonths,
                        paidFromIncomeId = it.paidFromIncomeId,
                    )
                } ?: FixedCostForm(preset = preset)
        }

        fun cancelForm() {
            form.value = null
        }

        /** Every edit clears the shown problems; they come back on the next save attempt. */
        fun updateForm(change: (FixedCostForm) -> FixedCostForm) {
            form.update { current -> current?.let { change(it).copy(problems = emptyList()) } }
        }

        /** A blank name takes [defaultName]: the preset's label, or nothing for a custom cost. */
        fun saveForm(defaultName: String) {
            val current = form.value ?: return
            val cost = current.toCost(defaultName)
            val problems = cost.validate()
            if (problems.isNotEmpty()) {
                form.value = current.copy(problems = problems)
                return
            }
            // The form closes before the write starts: a second tap on Save finds no form,
            // so one tap is one cost. It comes back only if the write fails.
            form.value = null
            write(onFailure = { form.value = current }) {
                inputs.saveFixedCost(cost)
                // A saved cost answers the question: an earlier "none" no longer holds.
                profiles.setNoFixedCosts(false)
            }
        }

        /** Also closes the form if it holds this cost, so Save cannot bring it back. */
        fun delete(id: Long) {
            if (form.value?.id == id) form.value = null
            write { inputs.deleteFixedCost(id) }
        }

        fun next() {
            if (!state.value.canContinue) return
            write {
                profiles.setNoFixedCosts(false)
                profiles.setOnboardingStep(OnboardingStep.Goals)
            }
        }

        /**
         * Q-L option B: "I have no fixed costs" is an answer, not a skip. Only
         * offered while none are saved, and checked again against storage.
         */
        fun noFixedCosts() =
            write {
                if (inputs.fixedCosts().first().isNotEmpty()) return@write
                profiles.setNoFixedCosts(true)
                profiles.setOnboardingStep(OnboardingStep.Goals)
            }

        fun back() = write { profiles.setOnboardingStep(OnboardingStep.Income) }

        private fun write(
            onFailure: () -> Unit = {},
            block: suspend () -> Unit,
        ) {
            saveFailed.value = false
            viewModelScope.launch {
                runCatching { block() }.onFailure { e ->
                    if (!e.isStorageFailure()) throw e
                    saveFailed.value = true
                    onFailure()
                }
            }
        }

        private companion object {
            const val STOP_TIMEOUT_MS = 5_000L
        }
    }

private fun FixedCostForm.toCost(defaultName: String) =
    FixedCost(
        id = id,
        preset = preset,
        name = name.ifBlank { defaultName },
        amountPaise = Rupees.parse(amount) ?: 0,
        dueDay = dueDay.toIntOrNull() ?: 0,
        repeatMonths = repeatMonths,
        paidFromIncomeId = paidFromIncomeId,
    )
