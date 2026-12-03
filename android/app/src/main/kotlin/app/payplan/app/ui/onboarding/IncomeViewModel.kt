package app.payplan.app.ui.onboarding

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.ProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import javax.inject.Inject

/** The add/edit form, as typed. [id] 0 means a new income. */
data class IncomeForm(
    val id: Long = 0,
    val type: IncomeType = IncomeType.Salary,
    val name: String = "",
    val amount: String = "",
    val frequency: IncomeFrequency = IncomeFrequency.Monthly,
    val payDay: String = "",
    val minimum: String = Rupees.toInput(IncomeSource.DEFAULT_MINIMUM_PAISE),
    val problems: List<InputProblem> = emptyList(),
)

data class IncomeUiState(
    val incomes: List<IncomeSource> = emptyList(),
    val planPerSource: Boolean = false,
    val form: IncomeForm? = null,
    val saveFailed: Boolean = false,
) {
    /** At least one income is required: the plan is made from it (Q-L). */
    val canContinue get() = incomes.isNotEmpty() && form == null
}

/** Onboarding step 2 (FR-7, FR-8, FR-9). */
@HiltViewModel
class IncomeViewModel
    @Inject
    constructor(
        private val inputs: PlanInputsRepository,
        private val profiles: ProfileRepository,
    ) : ViewModel() {
        private val form = MutableStateFlow<IncomeForm?>(null)
        private val saveFailed = MutableStateFlow(false)

        val state: StateFlow<IncomeUiState> =
            combine(inputs.incomes(), profiles.observe(), form, saveFailed) { incomes, profile, form, failed ->
                IncomeUiState(incomes, profile?.planPerSource ?: false, form, failed)
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), IncomeUiState())

        /** Opens the form: empty for a new income, filled for [income]. */
        fun openForm(income: IncomeSource? = null) {
            form.value =
                income?.let {
                    IncomeForm(
                        id = income.id,
                        type = income.type,
                        name = income.name,
                        amount = Rupees.toInput(income.amountPaise),
                        frequency = income.frequency,
                        payDay = income.payDay?.toString().orEmpty(),
                        minimum = Rupees.toInput(income.minimumPaise ?: IncomeSource.DEFAULT_MINIMUM_PAISE),
                    )
                } ?: IncomeForm()
        }

        fun cancelForm() {
            form.value = null
        }

        /** Every edit clears the shown problems; they come back on the next save attempt. */
        fun updateForm(change: (IncomeForm) -> IncomeForm) {
            form.update { current -> current?.let { change(it).copy(problems = emptyList()) } }
        }

        /** Saves the form. A blank name takes [defaultName], the type's label in the app language. */
        fun saveForm(defaultName: String) {
            val current = form.value ?: return
            val income = current.toIncome(defaultName)
            val problems = income.validate()
            if (problems.isNotEmpty()) {
                form.value = current.copy(problems = problems)
                return
            }
            // The form closes before the write starts: a second tap on Save finds no form,
            // so one tap is one income. It comes back only if the write fails.
            form.value = null
            write(onFailure = { form.value = current }) {
                // The payer flag is read from storage now, not from the form or the cached
                // list: the user may have picked another payer while the form was open.
                val stored = inputs.incomes().first()
                val paysFixedCosts = stored.firstOrNull { it.id == income.id }?.paysFixedCosts ?: stored.isEmpty()
                inputs.saveIncome(income.copy(paysFixedCosts = paysFixedCosts))
            }
        }

        /** Also closes the form if it holds this income, so Save cannot bring it back. */
        fun delete(id: Long) {
            if (form.value?.id == id) form.value = null
            write { inputs.deleteIncome(id) }
        }

        /** FR-9: the income that pays the fixed costs. */
        fun setPayer(income: IncomeSource) = write { inputs.setFixedCostPayer(income.id) }

        /** FR-9: one plan for all income, or one per source. */
        fun setPlanPerSource(perSource: Boolean) = write { profiles.setPlanPerSource(perSource) }

        /** Needs at least one income; if none pays the fixed costs yet, a salary (or the first) is chosen. */
        fun next() {
            val incomes = state.value.incomes
            if (incomes.isEmpty()) return
            write {
                if (incomes.none { it.paysFixedCosts }) {
                    val payer = incomes.firstOrNull { it.type == IncomeType.Salary } ?: incomes.first()
                    inputs.setFixedCostPayer(payer.id)
                }
                profiles.setOnboardingStep(OnboardingStep.FixedCosts)
            }
        }

        fun back() = write { profiles.setOnboardingStep(OnboardingStep.AboutYou) }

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

/** The form as an income; the payer flag is decided when saving. */
private fun IncomeForm.toIncome(defaultName: String): IncomeSource {
    val monthly = frequency == IncomeFrequency.Monthly
    return IncomeSource(
        id = id,
        type = type,
        name = name.ifBlank { defaultName },
        amountPaise = Rupees.parse(amount) ?: 0,
        frequency = frequency,
        payDay = if (monthly) payDay.toIntOrNull() else null,
        minimumPaise = if (monthly) null else Rupees.parse(minimum),
    )
}
