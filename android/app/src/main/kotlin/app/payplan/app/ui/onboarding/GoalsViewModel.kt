package app.payplan.app.ui.onboarding

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.plan.FixedCostMath
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.GoalPreset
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
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.time.Clock
import java.time.YearMonth
import java.time.ZoneId
import javax.inject.Inject

/** The add/edit form, as typed. [targetMonth] is YYYYMM or null for "no date". */
data class GoalForm(
    val id: Long = 0,
    val preset: GoalPreset? = null,
    val name: String = "",
    val target: String = "",
    val saved: String = "",
    val targetMonth: Int? = null,
    /** The month the goal was saved with: still allowed on an edit, even once it has passed. */
    val savedMonth: Int? = null,
    val problems: List<InputProblem> = emptyList(),
)

data class GoalsUiState(
    /** In priority order: the first is filled first (FR-14, FR-16). */
    val goals: List<Goal> = emptyList(),
    /** FR-15: 3 × monthly fixed costs (engine), offered while no emergency fund goal exists. */
    val emergencyFundSuggestion: Long? = null,
    val form: GoalForm? = null,
    val saveFailed: Boolean = false,
)

/** Onboarding step 4 (FR-14, FR-15). Optional: Skip is allowed (FR-79). */
@HiltViewModel
@OptIn(ExperimentalCoroutinesApi::class)
class GoalsViewModel
    @Inject
    constructor(
        private val inputs: PlanInputsRepository,
        private val profiles: ProfileRepository,
        math: FixedCostMath,
        private val clock: Clock,
    ) : ViewModel() {
        /** The open form, as typed: Compose snapshot state, so typing is synchronous. */
        var form by mutableStateOf<GoalForm?>(null)
            private set

        private val suggestionDismissed = MutableStateFlow(false)
        private val addingFund = MutableStateFlow(false)

        /** Writes run one at a time: a reorder reads the order, so two at once could undo each other. */
        private val writes = Mutex()
        private val saveFailed = MutableStateFlow(false)
        private val emergencyFund = inputs.fixedCosts().mapLatest { math.setAside(it)?.emergencyFundPaise ?: 0 }

        val state: StateFlow<GoalsUiState> =
            combine(
                inputs.goals(),
                emergencyFund,
                suggestionDismissed,
                addingFund,
                saveFailed,
            ) { goals, fund, dismissed, adding, failed ->
                val hasFund = goals.any { it.preset == GoalPreset.EmergencyFund }
                GoalsUiState(
                    goals = goals,
                    emergencyFundSuggestion = fund.takeIf { it > 0 && !hasFund && !dismissed && !adding },
                    saveFailed = failed,
                )
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), GoalsUiState())

        /**
         * The earliest target month: next month. ADR-0003 §6: the money must
         * be ready before the target month starts, so this month is too late.
         * The injected clock is UTC; the month is the phone's own (India is
         * 5:30 ahead, so UTC is still last month on the 1st before 5:30 am).
         */
        val earliestTargetMonth: Int get() = YearMonth.now(clock.withZone(ZoneId.systemDefault())).plusMonths(1).toKey()

        /** A preset opens the form with its name; null opens a custom goal; [goal] edits. */
        fun openForm(
            preset: GoalPreset? = null,
            goal: Goal? = null,
        ) {
            form =
                goal?.let {
                    GoalForm(
                        id = it.id,
                        preset = it.preset,
                        name = it.name,
                        target = Rupees.toInput(it.targetPaise),
                        saved = if (it.savedPaise == 0L) "" else Rupees.toInput(it.savedPaise),
                        targetMonth = it.targetYearMonth,
                        savedMonth = it.targetYearMonth,
                    )
                } ?: GoalForm(preset = preset)
        }

        fun cancelForm() {
            form = null
        }

        fun updateForm(change: (GoalForm) -> GoalForm) {
            form = form?.let { change(it).copy(problems = emptyList()) }
        }

        fun saveForm(defaultName: String) {
            val current = form ?: return
            val goal = current.toGoal(defaultName)
            val problems = goal.validate() + current.monthProblems()
            if (problems.isNotEmpty()) {
                form = current.copy(problems = problems)
                return
            }
            // One tap is one goal: the form closes before the write starts.
            form = null
            write(onFailure = { form = current }) { inputs.saveGoal(goal) }
        }

        /** Also closes the form if it holds this goal, so Save cannot bring it back. */
        fun delete(id: Long) {
            if (form?.id == id) form = null
            write { inputs.deleteGoal(id) }
        }

        /** FR-14 priority: moves a goal one place earlier ([up]) or later. */
        fun move(
            id: Long,
            up: Boolean,
        ) = write {
            val ids =
                inputs
                    .goals()
                    .first()
                    .map { it.id }
                    .toMutableList()
            val from = ids.indexOf(id)
            val to = if (up) from - 1 else from + 1
            if (from < 0 || to !in ids.indices) return@write
            ids.add(to, ids.removeAt(from))
            inputs.setGoalOrder(ids)
        }

        /** FR-15: adds the suggested emergency fund as the first goal. A second tap adds nothing. */
        fun addEmergencyFund(name: String) {
            if (addingFund.value) return
            val amount = state.value.emergencyFundSuggestion ?: return
            addingFund.value = true
            write(onFailure = { addingFund.value = false }) {
                inputs.saveGoalFirst(Goal(preset = GoalPreset.EmergencyFund, name = name, targetPaise = amount))
                // The saved goal now hides the card; removing it later brings the card back.
                addingFund.value = false
            }
        }

        fun dismissSuggestion() {
            suggestionDismissed.value = true
        }

        /** Ends onboarding. With no goals it is the Skip of FR-79: Home lists "Add a goal". */
        fun finish() {
            if (form != null) return
            write { profiles.setOnboardingStep(OnboardingStep.Done) }
        }

        /** Waits while a form is open, like [finish]: going back would drop what was typed. */
        fun back() {
            if (form != null) return
            write { profiles.setOnboardingStep(OnboardingStep.FixedCosts) }
        }

        private fun GoalForm.monthProblems(): List<InputProblem> =
            listOfNotNull(
                InputProblem.TargetMonthInvalid.takeIf {
                    targetMonth != null && targetMonth < earliestTargetMonth && targetMonth != savedMonth
                },
            )

        private fun write(
            onFailure: () -> Unit = {},
            block: suspend () -> Unit,
        ) {
            saveFailed.value = false
            viewModelScope.launch {
                runCatching { writes.withLock { block() } }.onFailure { e ->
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

/** YYYYMM, the stored form of a target month (Goal.targetYearMonth). */
fun YearMonth.toKey(): Int = year * MONTHS_KEY + monthValue

fun yearMonthOf(key: Int): YearMonth = YearMonth.of(key / MONTHS_KEY, key % MONTHS_KEY)

private const val MONTHS_KEY = 100

private fun GoalForm.toGoal(defaultName: String) =
    Goal(
        id = id,
        preset = preset,
        name = name.ifBlank { defaultName },
        targetPaise = Rupees.parse(target) ?: 0,
        savedPaise = Rupees.parse(saved) ?: 0,
        targetYearMonth = targetMonth,
    )
