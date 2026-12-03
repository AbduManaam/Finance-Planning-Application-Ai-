package app.payplan.engine.bridge

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.addJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonArray

/** One fixed cost as the engine sees it (engine/fixed.go). Money is paise. */
data class EngineFixedCost(
    val name: String,
    val amountPaise: Long,
    val repeatMonths: Int,
)

/** The engine's answer to "what is left to plan after fixed costs" (FR-12, FR-15, FR-40). */
sealed interface ToPlanResult {
    data class Ok(
        /** Monthly set-aside for all costs: non-monthly costs are spread (₹12,000 yearly → ₹1,000). */
        val monthlyFixedPaise: Long,
        val toPlanPaise: Long,
        /** FR-15: 3 × monthly fixed costs. */
        val emergencyFundPaise: Long,
    ) : ToPlanResult

    /** FR-40: the income does not cover the fixed costs by [shortfallPaise]. */
    data class Shortfall(
        val shortfallPaise: Long,
    ) : ToPlanResult

    /** Any other engine error, e.g. an unsupported repeat; a bug if it happens. */
    data class Failed(
        val code: String,
        val message: String,
    ) : ToPlanResult
}

/** Typed `toPlan` call (golden file `to_plan_arjun.json`). */
fun PayPlanEngine.toPlan(
    incomePaise: Long,
    costs: List<EngineFixedCost>,
): ToPlanResult {
    val request =
        buildJsonObject {
            put("income", incomePaise)
            putJsonArray("costs") {
                costs.forEach { cost ->
                    addJsonObject {
                        put("name", cost.name)
                        put("amount", cost.amountPaise)
                        put("repeatMonths", cost.repeatMonths)
                    }
                }
            }
        }
    return when (val r = call("toPlan", request)) {
        is EngineResult.Ok -> {
            val obj = r.result as? JsonObject
            val fixed = obj?.paise("monthlyFixed")
            val toPlan = obj?.paise("toPlan")
            val fund = obj?.paise("emergencyFund")
            if (fixed == null || toPlan == null || fund == null) {
                ToPlanResult.Failed("internal", "toPlan result is missing a field")
            } else {
                ToPlanResult.Ok(fixed, toPlan, fund)
            }
        }
        is EngineResult.Err ->
            r.shortfall?.let { ToPlanResult.Shortfall(it) } ?: ToPlanResult.Failed(r.code, r.message)
    }
}

private fun JsonObject.paise(key: String): Long? = this[key]?.jsonPrimitive?.longOrNull
