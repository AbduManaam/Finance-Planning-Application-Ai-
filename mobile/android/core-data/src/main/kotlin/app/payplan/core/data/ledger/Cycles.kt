package app.payplan.core.data.ledger

import androidx.room.withTransaction
import app.payplan.core.data.db.CycleEntity
import app.payplan.core.data.db.MonthReviewEntity
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.plan.GoalLedgerProblem
import app.payplan.core.data.plan.GoalLedgerResult
import app.payplan.core.data.plan.GoalSavingsLedger
import java.time.Clock
import java.time.LocalDate

/** Where extra salary above expected went for one cycle (FR-39). */
enum class BonusChoice(
    val key: String,
) {
    Goals("goals"),
    Spend("spend"),
    Ignore("ignore"),
    ;

    companion object {
        fun fromKey(key: String): BonusChoice? = entries.firstOrNull { it.key == key }
    }
}

/** One plan month as the engine built it (FR-36): [start] to [end], both included. */
data class Cycle(
    val id: Long = 0,
    val scheduled: LocalDate,
    val start: LocalDate,
    val end: LocalDate,
    /** The first month, joined part-way through (amounts shared by days left). */
    val partial: Boolean = false,
    /** FR-39: actual salary received this cycle, or null when using the usual salary. */
    val actualIncomePaise: Long? = null,
    val bonusChoice: BonusChoice? = null,
    /** FR-40: user chose to cover a shortfall from their own savings outside PayPlan. */
    val coverShortfallFromSavings: Boolean = false,
)

/** What happened when a new month was started. */
sealed interface CycleStart {
    data class Started(
        val cycle: Cycle,
    ) : CycleStart

    /** A month for this pay date or a later one is already running: nothing changed. */
    data class AlreadyStarted(
        val cycle: Cycle,
    ) : CycleStart
}

/** Where a month's unspent Spend goes (FR-52). */
enum class RolloverTo(
    val key: String,
) {
    /** The default. */
    Save("save"),
    NextSpend("next_spend"),
    ;

    companion object {
        fun fromKey(key: String): RolloverTo? = entries.firstOrNull { it.key == key }
    }
}

/**
 * A month's closing review (FR-51, FR-52). The amounts are the engine's
 * (`rollover`); [goalId] is the goal the Save rollover was added to.
 */
data class MonthReview(
    val id: Long = 0,
    val cycleId: Long,
    val unspentPaise: Long,
    val rolloverTo: RolloverTo,
    val toSavePaise: Long,
    val toNextSpendPaise: Long,
    val goalId: Long? = null,
    val rolloverConfirmed: Boolean = false,
)

/** What happened when a month was closed. */
sealed interface MonthClose {
    data class Closed(
        val review: MonthReview,
    ) : MonthClose

    /** The month was already closed: nothing changed, the first review stands. */
    data class AlreadyClosed(
        val review: MonthReview,
    ) : MonthClose

    /** Confirmed rollover savings failed ledger validation (e.g. above target). */
    data class Rejected(
        val problem: GoalLedgerProblem,
    ) : MonthClose
}

/**
 * Plan months on the encrypted database (FR-36–FR-38). A month starts only
 * when the user confirms the salary (FR-37); the dates come from the engine.
 */
interface CycleRepository {
    /** The month running now, or null before the first one. */
    suspend fun current(): Cycle?

    /**
     * Starts the month for [cycle]'s pay date. When it starts before the
     * running month's last day (early salary, FR-38), the running month is
     * closed the day before, so no day is in two months.
     */
    suspend fun start(cycle: Cycle): CycleStart

    /**
     * The month before the running one (the one a review is for, FR-51), or
     * before the month for pay date [before].
     */
    suspend fun previous(before: LocalDate? = null): Cycle?

    /** The saved review of a month, or null while it is not closed. */
    suspend fun review(cycleId: Long): MonthReview?

    /** FR-39, FR-40: records the cycle's actual salary, bonus choice, or shortfall savings decision. */
    suspend fun updateIncome(
        id: Long,
        actualIncomePaise: Long?,
        bonusChoice: BonusChoice?,
        coverShortfallFromSavings: Boolean,
    ): Cycle?

    /**
     * Closes a month once (FR-52). When [MonthReview.rolloverConfirmed] is true
     * and a Save rollover targets a goal, an idempotent `rollover` ledger entry
     * is written and [goals.savedPaise] is incremented atomically in the same transaction.
     */
    suspend fun close(
        review: MonthReview,
        goalSavedAfter: Long? = null,
    ): MonthClose
}

class LocalCycleRepository(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : CycleRepository {
    override suspend fun current(): Cycle? = database().cycleDao().latest()?.toModel()

    override suspend fun start(cycle: Cycle): CycleStart {
        require(!cycle.end.isBefore(cycle.start)) { "a cycle ends on or after its start" }
        require(cycle.actualIncomePaise == null || cycle.actualIncomePaise >= 0) { "actual income is never negative" }
        val db = database()
        return db.withTransaction {
            val dao = db.cycleDao()
            val running = dao.latest()
            if (running != null && running.scheduledEpochDay >= cycle.scheduled.toEpochDay()) {
                CycleStart.AlreadyStarted(running.toModel())
            } else {
                val previousEnd = cycle.start.minusDays(1).toEpochDay()
                if (running != null && running.endEpochDay > previousEnd) {
                    dao.setEnd(running.id, maxOf(previousEnd, running.startEpochDay))
                }
                val row =
                    CycleEntity(
                        scheduledEpochDay = cycle.scheduled.toEpochDay(),
                        startEpochDay = cycle.start.toEpochDay(),
                        endEpochDay = cycle.end.toEpochDay(),
                        partial = cycle.partial,
                        createdAtEpochMs = clock.millis(),
                        actualIncomePaise = cycle.actualIncomePaise,
                        bonusChoice = cycle.bonusChoice?.key,
                        coverShortfallFromSavings = cycle.coverShortfallFromSavings,
                    )
                CycleStart.Started(row.copy(id = dao.insert(row)).toModel())
            }
        }
    }

    override suspend fun updateIncome(
        id: Long,
        actualIncomePaise: Long?,
        bonusChoice: BonusChoice?,
        coverShortfallFromSavings: Boolean,
    ): Cycle? {
        require(actualIncomePaise == null || actualIncomePaise >= 0) { "actual income is never negative" }
        val db = database()
        return db.withTransaction {
            val dao = db.cycleDao()
            if (dao.byId(id) == null) {
                null
            } else {
                dao.setIncomeAdjustment(id, actualIncomePaise, bonusChoice?.key, coverShortfallFromSavings)
                dao.byId(id)?.toModel()
            }
        }
    }

    override suspend fun previous(before: LocalDate?): Cycle? {
        val dao = database().cycleDao()
        val scheduled = before?.toEpochDay() ?: dao.latest()?.scheduledEpochDay ?: return null
        return dao.before(scheduled)?.toModel()
    }

    override suspend fun review(cycleId: Long): MonthReview? = database().monthReviewDao().forCycle(cycleId)?.toModel()

    override suspend fun close(
        review: MonthReview,
        goalSavedAfter: Long?,
    ): MonthClose {
        require(review.toSavePaise >= 0 && review.toNextSpendPaise >= 0) { "rollover amounts are never negative" }
        val shouldCredit =
            review.rolloverConfirmed &&
                review.rolloverTo == RolloverTo.Save &&
                review.toSavePaise > 0L &&
                review.goalId != null
        val db = database()
        return db.withTransaction {
            val reviews = db.monthReviewDao()
            val existing = reviews.forCycle(review.cycleId)
            if (existing != null) {
                MonthClose.AlreadyClosed(existing.toModel())
            } else {
                if (shouldCredit) {
                    val result =
                        GoalSavingsLedger.recordRolloverInTx(
                            db = db,
                            clock = clock,
                            cycleId = review.cycleId,
                            goalId = review.goalId!!,
                            amountPaise = review.toSavePaise,
                        )
                    if (result is GoalLedgerResult.Rejected) {
                        return@withTransaction MonthClose.Rejected(result.problem)
                    }
                }
                val persistedGoalId = if (shouldCredit) review.goalId else null
                val row =
                    MonthReviewEntity(
                        cycleId = review.cycleId,
                        unspentPaise = review.unspentPaise,
                        rolloverTo = review.rolloverTo.key,
                        toSavePaise = review.toSavePaise,
                        toNextSpendPaise = review.toNextSpendPaise,
                        goalId = persistedGoalId,
                        createdAtEpochMs = clock.millis(),
                        rolloverConfirmed = shouldCredit,
                    )
                val id = reviews.insert(row)
                MonthClose.Closed(row.copy(id = id).toModel())
            }
        }
    }
}

private fun MonthReviewEntity.toModel() =
    MonthReview(
        id = id,
        cycleId = cycleId,
        unspentPaise = unspentPaise,
        rolloverTo = RolloverTo.fromKey(rolloverTo) ?: RolloverTo.Save,
        toSavePaise = toSavePaise,
        toNextSpendPaise = toNextSpendPaise,
        goalId = goalId,
        rolloverConfirmed = rolloverConfirmed,
    )

private fun CycleEntity.toModel() =
    Cycle(
        id = id,
        scheduled = LocalDate.ofEpochDay(scheduledEpochDay),
        start = LocalDate.ofEpochDay(startEpochDay),
        end = LocalDate.ofEpochDay(endEpochDay),
        partial = partial,
        actualIncomePaise = actualIncomePaise,
        bonusChoice = bonusChoice?.let(BonusChoice::fromKey),
        coverShortfallFromSavings = coverShortfallFromSavings,
    )
