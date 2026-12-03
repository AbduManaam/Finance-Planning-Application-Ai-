package app.payplan.app.plan

import app.payplan.core.data.plan.FixedCost
import app.payplan.engine.bridge.EngineFixedCost
import app.payplan.engine.bridge.PayPlanEngine
import app.payplan.engine.bridge.ToPlanResult
import app.payplan.engine.bridge.toPlan
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import javax.inject.Inject

/** Monthly set-aside for fixed costs (FR-12): per cost and in total, in paise. */
data class SetAside(
    val totalPaise: Long,
    val perCostPaise: Map<Long, Long>,
    /** FR-15: the suggested emergency fund, 3 × the monthly set-aside (engine). */
    val emergencyFundPaise: Long = 0,
)

/** Fixed-cost numbers. Every money number comes from the engine (CLAUDE.md). */
fun interface FixedCostMath {
    /**
     * Null if the engine refuses the costs: a bug, since they are validated
     * before saving. The screen then says so instead of hiding the total.
     */
    suspend fun setAside(costs: List<FixedCost>): SetAside?
}

/**
 * Asks the engine's `toPlan` for the set-aside. The income passed is the
 * costs' own total, which always covers their set-aside, so the answer is
 * never a shortfall; the real income check comes with the plan (M4, FR-40).
 */
class EngineFixedCostMath
    @Inject
    constructor(
        private val engine: PayPlanEngine,
    ) : FixedCostMath {
        override suspend fun setAside(costs: List<FixedCost>): SetAside? =
            withContext(Dispatchers.Default) {
                val perCost = costs.associate { it.id to toPlan(listOf(it))?.monthlyFixedPaise }
                val total = toPlan(costs)
                if (total == null || perCost.values.any { it == null }) {
                    null
                } else {
                    SetAside(total.monthlyFixedPaise, perCost.mapValues { it.value!! }, total.emergencyFundPaise)
                }
            }

        private fun toPlan(costs: List<FixedCost>): ToPlanResult.Ok? {
            if (costs.isEmpty()) return ToPlanResult.Ok(monthlyFixedPaise = 0, toPlanPaise = 0, emergencyFundPaise = 0)
            val input = costs.map { EngineFixedCost(it.name, it.amountPaise, it.repeatMonths) }
            return engine.toPlan(costs.sumOf { it.amountPaise }, input) as? ToPlanResult.Ok
        }
    }
