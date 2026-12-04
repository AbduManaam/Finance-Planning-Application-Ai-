package app.payplan.core.data.plan

import androidx.room.withTransaction
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.PlanEntity
import app.payplan.core.data.db.PlanVersionEntity
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/**
 * The chosen rule and its history (FR-19–FR-24, FR-77). Versions are
 * append-only: nothing here edits or deletes one, so the plan's past stays
 * readable for month-end review.
 */
interface PlanRepository {
    /** The plan for [incomeSourceId] (null = all income), created on first use. */
    suspend fun planId(incomeSourceId: Long? = null): Long

    /** The rule in force, or null before the user has chosen one. */
    fun currentVersion(planId: Long): Flow<PlanVersion?>

    /** Every version, newest first. */
    suspend fun history(planId: Long): List<PlanVersion>

    /**
     * Saves [rule] with the split the engine gave, as a new version.
     * FR-77: refused with [PlanChangeResult.AlreadyChangedToday] when a change
     * was already saved today. The first choice, in onboarding, is not a
     * change, so the user may still change their mind on the same day.
     */
    suspend fun choose(
        planId: Long,
        rule: String,
        splitJson: String,
        reason: PlanChangeReason,
        effectiveFrom: LocalDate,
    ): PlanChangeResult
}

class LocalPlanRepository(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
    private val zone: ZoneId = ZoneId.systemDefault(),
) : PlanRepository {
    /**
     * The mode is [PlanMode.Combined] for every plan v1 creates (Q-O). This
     * class cannot read `profile.planPerSource` — it is handed a database and
     * a clock and nothing else — so the user's onboarding preference cannot
     * quietly become a second answer to how a plan was built. When per-income
     * plans arrive in Plus, the preference becomes the input that chooses this
     * value; until then the column records one fact, written in one place.
     *
     * `uniq_one_combined_plan` (v5) keeps the combined plan single in the
     * database; this transaction stops a race from reaching it.
     */
    override suspend fun planId(incomeSourceId: Long?): Long {
        val db = database()
        return db.withTransaction {
            val dao = db.planDao()
            dao.forIncome(incomeSourceId)?.id
                ?: dao.insert(
                    PlanEntity(
                        incomeSourceId = incomeSourceId,
                        mode = if (incomeSourceId == null) PlanMode.Combined.key else PlanMode.PerSource.key,
                    ),
                )
        }
    }

    override fun currentVersion(planId: Long): Flow<PlanVersion?> =
        flow { emitAll(database().planVersionDao().observeLatest(planId).map { it?.toModel() }) }

    override suspend fun history(planId: Long): List<PlanVersion> =
        database().planVersionDao().history(planId).map { it.toModel() }

    override suspend fun choose(
        planId: Long,
        rule: String,
        splitJson: String,
        reason: PlanChangeReason,
        effectiveFrom: LocalDate,
    ): PlanChangeResult {
        require(rule.isNotBlank()) { "a plan version needs a rule id" }
        require(splitJson.isNotBlank()) { "a plan version needs the engine's split" }
        val db = database()
        val today = LocalDate.now(clock.withZone(zone))
        return db.withTransaction {
            val dao = db.planVersionDao()
            if (reason != PlanChangeReason.Onboarding && dao.changesOn(planId, today.toEpochDay()) > 0) {
                val last = dao.lastChangeDay(planId)?.let(LocalDate::ofEpochDay) ?: today
                PlanChangeResult.AlreadyChangedToday(lastChangedOn = last, nextAllowedOn = today.plusDays(1))
            } else {
                val row =
                    PlanVersionEntity(
                        planId = planId,
                        rule = rule,
                        splitJson = splitJson,
                        effectiveFromEpochDay = effectiveFrom.toEpochDay(),
                        createdReason = reason.key,
                        createdAtEpochMs = clock.millis(),
                        createdOnEpochDay = today.toEpochDay(),
                    )
                PlanChangeResult.Saved(row.copy(id = dao.insert(row)).toModel())
            }
        }
    }
}

private fun PlanVersionEntity.toModel() =
    PlanVersion(
        id = id,
        planId = planId,
        rule = rule,
        splitJson = splitJson,
        effectiveFrom = LocalDate.ofEpochDay(effectiveFromEpochDay),
        reason = PlanChangeReason.fromKey(createdReason),
        createdAt = Instant.ofEpochMilli(createdAtEpochMs),
    )
