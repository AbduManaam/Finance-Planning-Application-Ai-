package app.payplan.engine.bridge

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.decodeFromJsonElement
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put

/**
 * What a bucket's money is for (engine/rules.go). Only save, and invest when
 * the config flag is on, count toward goals (D-3).
 */
@Serializable
enum class BucketKind {
    @SerialName("spend")
    Spend,

    @SerialName("invest")
    Invest,

    @SerialName("save")
    Save,
}

/** One part of a percentage rule. [bp] is basis points: 75% is 7,500 (ADR-0003 §1). */
@Serializable
data class EngineBucketSpec(
    val name: String,
    val kind: BucketKind,
    val bp: Int,
)

/** FR-17: a custom split as exact monthly amounts; Spend takes what is left. */
@Serializable
data class EngineAmountSplit(
    @SerialName("invest") val investPaise: Long,
    @SerialName("save") val savePaise: Long,
)

/** A rule as the engine states it: by basis points, or by exact amounts. */
@Serializable
data class EngineRule(
    val id: String,
    val buckets: List<EngineBucketSpec> = emptyList(),
    val amounts: EngineAmountSplit? = null,
)

/** Money given to one bucket for a cycle. */
@Serializable
data class EngineAllocation(
    val name: String,
    val kind: BucketKind,
    @SerialName("amount") val amountPaise: Long,
)

/** Money per bucket kind. */
@Serializable
data class EngineKindTotals(
    @SerialName("spend") val spendPaise: Long,
    @SerialName("invest") val investPaise: Long,
    @SerialName("save") val savePaise: Long,
)

/** FR-23: one named job in a zero-based plan. */
@Serializable
data class EngineJob(
    val name: String,
    val kind: BucketKind,
    @SerialName("amount") val amountPaise: Long,
)

/** FR-20: one amount seen per month, week and day. */
@Serializable
data class EnginePeriod(
    @SerialName("month") val monthPaise: Long,
    @SerialName("week") val weekPaise: Long,
    @SerialName("day") val dayPaise: Long,
)

/** The buckets of a split or a zero-based plan, with their totals. */
data class EnginePlan(
    val buckets: List<EngineAllocation>,
    val totals: EngineKindTotals,
)

/** FR-19, FR-24: the money a rule gives each bucket. */
sealed interface SplitResult {
    data class Ok(
        val plan: EnginePlan,
    ) : SplitResult

    /** FR-22: the parts do not total 100%, so nothing is split. */
    data object NotHundredPercent : SplitResult

    data class Failed(
        val code: String,
        val message: String,
    ) : SplitResult
}

/** FR-23: a zero-based plan is only a plan once every rupee has a job. */
sealed interface ZeroBasedResult {
    data class Ok(
        val plan: EnginePlan,
    ) : ZeroBasedResult

    /** [leftPaise] is what has no job yet, or negative when the jobs overspend. */
    data class Unassigned(
        val leftPaise: Long,
    ) : ZeroBasedResult

    data class Failed(
        val code: String,
        val message: String,
    ) : ZeroBasedResult
}

/**
 * The rule exactly as the engine is asked for it. This is what a plan version
 * stores (`plan_versions.splitJson`): replaying a saved plan means sending the
 * engine the same bytes again, so nothing else ever works out what a rule means.
 */
fun EngineRule.toEngineJson(): String = wire.encodeToString(this)

/** FR-19: the standard rules, in the order the app offers them. */
fun PayPlanEngine.standardRules(): List<EngineRule>? = decodeOrNull(call("standardRules", buildJsonObject { }))

/**
 * FR-21: the rule to mark Recommended for this user. Null when the engine
 * refuses, and then no rule is marked: the user still chooses freely.
 */
fun PayPlanEngine.recommend(
    occupation: String,
    irregular: Boolean,
): String? {
    val request =
        buildJsonObject {
            put("occupation", occupation)
            put("irregular", irregular)
        }
    return decodeOrNull<RecommendPayload>(call("recommend", request))?.rule
}

/** FR-19, FR-24: splits [toPlanPaise] by [rule], fixed costs already taken out. */
fun PayPlanEngine.split(
    toPlanPaise: Long,
    rule: EngineRule,
): SplitResult {
    val request =
        buildJsonObject {
            put("toPlan", toPlanPaise)
            put("rule", wire.encodeToJsonElement(rule))
        }
    return when (val r = call("split", request)) {
        is EngineResult.Ok ->
            decodeOrNull<PlanPayload>(r)?.let { SplitResult.Ok(it.toPlan()) }
                ?: SplitResult.Failed("internal", "split result could not be read")
        is EngineResult.Err ->
            if (r.code == SPLIT_TOTAL) SplitResult.NotHundredPercent else SplitResult.Failed(r.code, r.message)
    }
}

/** FR-23: checks that [jobs] use every rupee of [amountPaise] and returns the buckets. */
fun PayPlanEngine.zeroBased(
    amountPaise: Long,
    jobs: List<EngineJob>,
): ZeroBasedResult {
    val request =
        buildJsonObject {
            put("amount", amountPaise)
            put("jobs", wire.encodeToJsonElement(jobs))
        }
    return when (val r = call("zeroBased", request)) {
        is EngineResult.Ok ->
            decodeOrNull<PlanPayload>(r)?.let { ZeroBasedResult.Ok(it.toPlan()) }
                ?: ZeroBasedResult.Failed("internal", "zero-based result could not be read")
        is EngineResult.Err ->
            r.left?.let { ZeroBasedResult.Unassigned(it) } ?: ZeroBasedResult.Failed(r.code, r.message)
    }
}

/**
 * FR-20: [amountPaise] over [days], e.g. ₹20,250 over 30 days is ₹675 a day
 * and ₹4,725 a week. Null when the engine refuses (no days, out of range).
 */
fun PayPlanEngine.periods(
    amountPaise: Long,
    days: Int,
): EnginePeriod? {
    val request =
        buildJsonObject {
            put("amount", amountPaise)
            put("days", days)
        }
    return decodeOrNull(call("periods", request))
}

@Serializable
private data class RecommendPayload(
    val rule: String,
)

@Serializable
private data class PlanPayload(
    val buckets: List<EngineAllocation>,
    val totals: EngineKindTotals,
) {
    fun toPlan() = EnginePlan(buckets, totals)
}

/** The engine's code for a rule whose parts do not total 100% (engine/mobile). */
private const val SPLIT_TOTAL = "split_total"

/** Lenient on unknown fields: a newer engine may answer with more than this app reads. */
private val wire = Json { ignoreUnknownKeys = true }

private inline fun <reified T> decodeOrNull(result: EngineResult): T? =
    (result as? EngineResult.Ok)?.let { runCatching { wire.decodeFromJsonElement<T>(it.result) }.getOrNull() }
