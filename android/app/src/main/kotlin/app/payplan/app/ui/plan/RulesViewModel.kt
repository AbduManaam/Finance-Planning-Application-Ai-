package app.payplan.app.ui.plan

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.app.plan.PlanMath
import app.payplan.app.plan.PlanMathResult
import app.payplan.app.plan.RuleChoices
import app.payplan.app.plan.RuleOption
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.plan.PlanChangeReason
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.plan.PlanRepository
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.ProfileRepository
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.flowOf
import kotlinx.coroutines.flow.mapLatest
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneId
import javax.inject.Inject

/** Why the screen cannot show amounts. */
enum class RulesProblem {
    /** No income entered yet, so there is nothing to split (FR-7). */
    NoIncome,

    /** FR-40: fixed costs are more than the income. */
    Shortfall,

    /** The engine refused: a bug, not something the user can fix. */
    EngineFailed,
}

data class RulesUiState(
    val loading: Boolean = true,
    val choices: RuleChoices? = null,
    val problem: RulesProblem? = null,
    val shortfallPaise: Long = 0,
    /** The rule in force, or null before one is chosen. */
    val chosenRule: String? = null,
    val chosenSplitJson: String? = null,
    /** The card whose amounts are open. */
    val openCard: String? = null,
    /** FR-77: set when a change was refused because one was already saved today. */
    val changeBlocked: PlanChangeResult.AlreadyChangedToday? = null,
    val saveFailed: Boolean = false,
)

internal fun RulesUiState.isChosen(option: RuleOption): Boolean =
    option.id == chosenRule && (option.id != "custom" || option.splitJson == chosenSplitJson)

/**
 * The rules screen (FR-19–FR-21, FR-77). Every amount on it comes from the
 * engine through [PlanMath]; this class only decides what is shown.
 */
@HiltViewModel
@OptIn(ExperimentalCoroutinesApi::class)
class RulesViewModel
    @Inject
    constructor(
        private val plans: PlanRepository,
        inputs: PlanInputsRepository,
        private val profiles: ProfileRepository,
        private val math: PlanMath,
        private val clock: Clock,
    ) : ViewModel() {
        private val openCard = MutableStateFlow<String?>(null)
        private val blocked = MutableStateFlow<PlanChangeResult.AlreadyChangedToday?>(null)
        private val saveFailed = MutableStateFlow(false)

        /** One plan for all income for now; per-income plans are FR-9, M5. */
        private val planId = MutableStateFlow<Long?>(null)

        private val answer =
            combine(inputs.incomes(), inputs.fixedCosts(), profiles.observe()) { incomes, costs, profile ->
                Triple(incomes, costs, profile?.occupation)
            }.mapLatest { (incomes, costs, occupation) ->
                math.rules(incomes, costs, occupation, daysInCycle())
            }

        private val current =
            planId.flatMapLatest { id -> if (id == null) flowOf(null) else plans.currentVersion(id) }

        val state: StateFlow<RulesUiState> =
            combine(answer, current, openCard, blocked, saveFailed) { result, version, open, stopped, failed ->
                RulesUiState(
                    loading = false,
                    choices = (result as? PlanMathResult.Ok)?.choices,
                    problem = result.problem(),
                    shortfallPaise = (result as? PlanMathResult.Shortfall)?.shortfallPaise ?: 0,
                    chosenRule = version?.rule,
                    chosenSplitJson = version?.splitJson,
                    openCard = open,
                    changeBlocked = stopped,
                    saveFailed = failed,
                )
            }.catch { e ->
                if (!e.isStorageFailure()) throw e
                emit(RulesUiState(loading = false, problem = RulesProblem.EngineFailed))
            }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(STOP_TIMEOUT_MS), RulesUiState())

        init {
            viewModelScope.launch {
                runCatching { plans.planId() }.onSuccess { planId.value = it }.onFailure { e ->
                    if (e.isStorageFailure()) saveFailed.value = true else throw e
                }
            }
        }

        /** Opens or closes a card's own amounts (FR-20). */
        fun toggle(key: String) {
            openCard.value = if (openCard.value == key) null else key
        }

        fun dismissBlocked() {
            blocked.value = null
        }

        /**
         * FR-21: saves [option] as the plan. The first choice is onboarding's,
         * a later one is a mid-month change, which FR-77 allows once a day.
         */
        fun choose(option: RuleOption) {
            viewModelScope.launch {
                val id = planId.value ?: runCatching { plans.planId() }.getOrNull() ?: return@launch
                planId.value = id
                runCatching {
                    val first = plans.currentVersion(id).first() == null
                    plans.choose(
                        planId = id,
                        rule = option.id,
                        splitJson = option.splitJson,
                        reason =
                            if (first || stillOnboarding()) {
                                PlanChangeReason.Onboarding
                            } else {
                                PlanChangeReason.MidMonth
                            },
                        effectiveFrom = today(),
                    )
                }.onSuccess { blocked.value = it as? PlanChangeResult.AlreadyChangedToday }
                    .onFailure { e -> if (e.isStorageFailure()) saveFailed.value = true else throw e }
            }
        }

        /**
         * FR-77 and Q-N: the once-a-day limit starts only when onboarding has
         * committed the plan. Until then every choice — the first and any
         * re-choice — is stored as [PlanChangeReason.Onboarding], which the
         * day's count ignores, so changing your mind during onboarding costs
         * nothing. No profile row yet means onboarding has not finished either.
         */
        private suspend fun stillOnboarding(): Boolean =
            profiles.observe().first()?.onboardingStep != OnboardingStep.Done

        /**
         * FR-20 needs a day count. The pay-day cycle arrives in M7; until then
         * the plan month is the calendar month the user is in. A day count is
         * a date, not money, so it is worked out here and not in the engine.
         */
        private fun daysInCycle(): Int = today().lengthOfMonth()

        /** The phone's own day, not UTC: the injected clock is UTC. */
        private fun today(): LocalDate = LocalDate.now(clock.withZone(ZoneId.systemDefault()))

        private fun PlanMathResult.problem(): RulesProblem? =
            when (this) {
                is PlanMathResult.Ok -> null
                is PlanMathResult.NoIncome -> RulesProblem.NoIncome
                is PlanMathResult.Shortfall -> RulesProblem.Shortfall
                is PlanMathResult.Failed -> RulesProblem.EngineFailed
            }

        private companion object {
            const val STOP_TIMEOUT_MS = 5_000L
        }
    }
