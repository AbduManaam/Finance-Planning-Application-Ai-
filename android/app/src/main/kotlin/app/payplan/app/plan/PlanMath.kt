package app.payplan.app.plan

import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.Occupation
import app.payplan.engine.bridge.EngineAllocation
import app.payplan.engine.bridge.EngineFixedCost
import app.payplan.engine.bridge.EngineKindTotals
import app.payplan.engine.bridge.EnginePeriod
import app.payplan.engine.bridge.EngineRule
import app.payplan.engine.bridge.PayPlanEngine
import app.payplan.engine.bridge.SplitResult
import app.payplan.engine.bridge.ToPlanResult
import app.payplan.engine.bridge.periods
import app.payplan.engine.bridge.recommend
import app.payplan.engine.bridge.split
import app.payplan.engine.bridge.standardRules
import app.payplan.engine.bridge.toEngineJson
import app.payplan.engine.bridge.toPlan
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject

/** One rule as the plan screen shows it. Every amount comes from the engine. */
data class RuleOption(
    /**
     * Stable per card: Custom has two presets under the one id `custom`, so
     * the id alone does not tell them apart.
     */
    val key: String,
    /** The engine's rule id: r50, r75, r80, jars or custom. */
    val id: String,
    val buckets: List<EngineAllocation>,
    /** Each bucket's share in basis points, for the label only — never money. */
    val shares: List<Int>,
    val totals: EngineKindTotals,
    /** FR-20: Spend per month, week and day. */
    val spend: EnginePeriod,
    /** What a plan version stores, so the engine can be asked again (FR-24). */
    val splitJson: String,
    /** FR-21: the one suggested for this user. Never locks the others. */
    val recommended: Boolean,
)

/** What the rules screen needs (FR-19–FR-21). */
data class RuleChoices(
    val incomePaise: Long,
    val monthlyFixedPaise: Long,
    val toPlanPaise: Long,
    val daysInCycle: Int,
    val options: List<RuleOption>,
    /** FR-21: set when the engine suggests Zero-based, which has no amounts yet. */
    val zeroBasedRecommended: Boolean,
)

/** Why the rules screen has no amounts to show. */
sealed interface PlanMathResult {
    data class Ok(
        val choices: RuleChoices,
    ) : PlanMathResult

    /** FR-40: the fixed costs are more than the income, by [shortfallPaise]. */
    data class Shortfall(
        val shortfallPaise: Long,
    ) : PlanMathResult

    data object NoIncome : PlanMathResult

    /** The engine refused: a bug, so the screen says so rather than showing nothing. */
    data object Failed : PlanMathResult
}

/** The plan's numbers. Every one of them comes from the engine (CLAUDE.md). */
fun interface PlanMath {
    suspend fun rules(
        incomes: List<IncomeSource>,
        costs: List<FixedCost>,
        occupation: Occupation?,
        daysInCycle: Int,
    ): PlanMathResult
}

class EnginePlanMath
    @Inject
    constructor(
        private val engine: PayPlanEngine,
    ) : PlanMath {
        override suspend fun rules(
            incomes: List<IncomeSource>,
            costs: List<FixedCost>,
            occupation: Occupation?,
            daysInCycle: Int,
        ): PlanMathResult =
            withContext(Dispatchers.Default) {
                val income = plannableIncome(incomes)
                if (incomes.isEmpty() || income <= 0) return@withContext PlanMathResult.NoIncome
                when (val plan = engine.toPlan(income, costs.map { it.toEngine() })) {
                    is ToPlanResult.Shortfall -> PlanMathResult.Shortfall(plan.shortfallPaise)
                    is ToPlanResult.Failed -> PlanMathResult.Failed
                    is ToPlanResult.Ok -> choices(plan, income, incomes, occupation, daysInCycle)
                }
            }

        private fun choices(
            plan: ToPlanResult.Ok,
            incomePaise: Long,
            incomes: List<IncomeSource>,
            occupation: Occupation?,
            daysInCycle: Int,
        ): PlanMathResult {
            val irregular = incomes.any { it.frequency == IncomeFrequency.Irregular }
            val suggested = engine.recommend(occupation?.key ?: Occupation.Other.key, irregular)
            val rules = engine.standardRules() ?: return PlanMathResult.Failed
            val options =
                rules.mapIndexed { index, rule -> option(index, rule, plan.toPlanPaise, daysInCycle, suggested) }
            // One rule the engine refuses is a bug in the rule, not a rule to hide.
            return if (options.any { it == null }) {
                PlanMathResult.Failed
            } else {
                PlanMathResult.Ok(
                    RuleChoices(
                        incomePaise = incomePaise,
                        monthlyFixedPaise = plan.monthlyFixedPaise,
                        toPlanPaise = plan.toPlanPaise,
                        daysInCycle = daysInCycle,
                        options = options.filterNotNull(),
                        zeroBasedRecommended = suggested == ZERO_BASED,
                    ),
                )
            }
        }

        private fun option(
            index: Int,
            rule: EngineRule,
            toPlanPaise: Long,
            daysInCycle: Int,
            suggested: String?,
        ): RuleOption? {
            val plan = (engine.split(toPlanPaise, rule) as? SplitResult.Ok)?.plan
            val spend = plan?.let { engine.periods(it.totals.spendPaise, daysInCycle) }
            if (plan == null || spend == null) return null
            return RuleOption(
                key = "${rule.id}#$index",
                id = rule.id,
                buckets = plan.buckets,
                shares = rule.buckets.map { it.bp },
                totals = plan.totals,
                spend = spend,
                splitJson = rule.toEngineJson(),
                // Custom has two presets under one id, so only the first of
                // them would wear the badge; the screen decides which (FR-21).
                recommended = rule.id == suggested,
            )
        }

        /**
         * The income a plan may be built on. Irregular income is planned from
         * its minimum, never from money that may not come (Q-J); a different
         * actual amount is handled when it arrives (FR-39, M5).
         */
        private fun plannableIncome(incomes: List<IncomeSource>): Long =
            incomes.sumOf {
                when (it.frequency) {
                    IncomeFrequency.Monthly -> it.amountPaise
                    IncomeFrequency.Irregular -> it.minimumPaise ?: 0
                }
            }

        private companion object {
            const val ZERO_BASED = "zero"
        }
    }

private fun FixedCost.toEngine() = EngineFixedCost(name, amountPaise, repeatMonths)
