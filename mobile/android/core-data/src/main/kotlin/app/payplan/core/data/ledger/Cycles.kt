package app.payplan.core.data.ledger

import androidx.room.withTransaction
import app.payplan.core.data.db.BalanceSnapshotEntity
import app.payplan.core.data.db.CycleEntity
import app.payplan.core.data.db.MonthReviewEntity
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.SnapshotBillItemEntity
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

/** Explicit cycle lifecycle states (ADR-0011 §6). */
enum class CycleState(
    val key: String,
) {
    AwaitingSalary("awaiting_salary"),
    PartialWaiting("partial_waiting"),
    ActiveEstimated("active_estimated"),
    ActiveFunded("active_funded"),
    Shortfall("shortfall"),
    ClosedPendingReview("closed_pending_review"),
    ClosedReviewed("closed_reviewed"),
    ;

    companion object {
        fun fromKey(key: String): CycleState? = entries.firstOrNull { it.key == key }
    }
}

enum class BalanceScope(
    val key: String,
) {
    BankPlusCash("bank_plus_cash"),
    BankOnly("bank_only"),
    CashOnly("cash_only"),
    ;

    companion object {
        fun fromKey(key: String): BalanceScope? = entries.firstOrNull { it.key == key }
    }
}

enum class SnapshotStatus(
    val key: String,
) {
    Active("active"),
    Superseded("superseded"),
    Expired("expired"),
    Cleared("cleared"),
    ;

    companion object {
        fun fromKey(key: String): SnapshotStatus? = entries.firstOrNull { it.key == key }
    }
}

enum class SnapshotIncomeState(
    val key: String,
) {
    Received("received"),
    Partial("partial"),
    Unreceived("unreceived"),
    Unknown("unknown"),
    ;

    companion object {
        fun fromKey(key: String): SnapshotIncomeState? = entries.firstOrNull { it.key == key }
    }
}

enum class SnapshotBillsState(
    val key: String,
) {
    AllPaid("all_paid"),
    SomeUnpaid("some_unpaid"),
    NonePaid("none_paid"),
    Unknown("unknown"),
    ;

    companion object {
        fun fromKey(key: String): SnapshotBillsState? = entries.firstOrNull { it.key == key }
    }
}

enum class SnapshotGoalCommitmentState(
    val key: String,
) {
    Included("included"),
    AlreadyOutside("already_outside"),
    None("none"),
    Unknown("unknown"),
    ;

    companion object {
        fun fromKey(key: String): SnapshotGoalCommitmentState? = entries.firstOrNull { it.key == key }
    }
}

enum class SnapshotSource(
    val key: String,
) {
    Onboarding("onboarding"),
    CycleStart("cycle_start"),
    Checkin("checkin"),
    Refresh("refresh"),
    ;

    companion object {
        fun fromKey(key: String): SnapshotSource? = entries.firstOrNull { it.key == key }
    }
}

enum class SnapshotBillStatus(
    val key: String,
) {
    PaidBeforeSnapshot("paid_before_snapshot"),
    UnpaidIncluded("unpaid_included"),
    PaidAfterSnapshot("paid_after_snapshot"),
    ExcludedOutsideScope("excluded_outside_scope"),
    ;

    companion object {
        fun fromKey(key: String): SnapshotBillStatus? = entries.firstOrNull { it.key == key }
    }
}

data class SnapshotBillItem(
    val id: Long = 0,
    val snapshotId: Long = 0,
    val fixedCostId: Long? = null,
    val nameSnapshot: String,
    val dueAmountPaise: Long,
    val status: SnapshotBillStatus,
    val settledSpendId: Long? = null,
    val updatedAtEpochMs: Long = 0,
)

data class BalanceSnapshot(
    val id: Long = 0,
    val cycleId: Long? = null,
    val status: SnapshotStatus,
    val supersedesSnapshotId: Long? = null,
    val scope: BalanceScope,
    val reportedBalancePaise: Long,
    val asOfEpochMs: Long,
    val asOfDate: LocalDate,
    val incomeState: SnapshotIncomeState,
    val billsState: SnapshotBillsState,
    val unpaidBillsIncludedPaise: Long,
    val periodicReservesIncludedPaise: Long,
    val savedInScopePaise: Long,
    val cycleGoalCommitmentState: SnapshotGoalCommitmentState,
    val plannedGoalCommitmentPaise: Long? = null,
    val source: SnapshotSource,
    val note: String? = null,
    val createdAtEpochMs: Long = 0,
    val billItems: List<SnapshotBillItem> = emptyList(),
)

data class NewSnapshotBillItem(
    val fixedCostId: Long? = null,
    val nameSnapshot: String,
    val dueAmountPaise: Long,
    val status: SnapshotBillStatus,
)

data class NewBalanceSnapshot(
    val cycleId: Long? = null,
    val scope: BalanceScope = BalanceScope.BankPlusCash,
    val reportedBalancePaise: Long,
    val asOfEpochMs: Long? = null,
    val asOfDate: LocalDate? = null,
    val incomeState: SnapshotIncomeState = SnapshotIncomeState.Received,
    val billsState: SnapshotBillsState = SnapshotBillsState.AllPaid,
    val unpaidBillsIncludedPaise: Long = 0L,
    val periodicReservesIncludedPaise: Long = 0L,
    val savedInScopePaise: Long = 0L,
    val cycleGoalCommitmentState: SnapshotGoalCommitmentState = SnapshotGoalCommitmentState.Included,
    val plannedGoalCommitmentPaise: Long? = null,
    val source: SnapshotSource = SnapshotSource.Refresh,
    val note: String? = null,
    val billItems: List<NewSnapshotBillItem> = emptyList(),
)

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
    val cycleState: CycleState = CycleState.ActiveEstimated,
    val waitingForRest: Boolean = false,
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
        waitingForRest: Boolean = false,
    ): Cycle?

    /** Returns the currently active reported balance snapshot, or null when in Estimated mode. */
    suspend fun currentSnapshot(): BalanceSnapshot?

    /** Returns recent snapshots (newest first) for history/audit/export. */
    suspend fun snapshots(limit: Int = 50): List<BalanceSnapshot>

    /** Returns snapshots strictly before ([beforeEpochMs], [beforeId]), newest first. */
    suspend fun snapshotsBefore(
        limit: Int = 50,
        beforeEpochMs: Long,
        beforeId: Long,
    ): List<BalanceSnapshot> = emptyList()

    /** Saves a new active balance snapshot, superseding any earlier active snapshot atomically. */
    suspend fun saveSnapshot(snapshot: NewBalanceSnapshot): BalanceSnapshot

    /** Clears active snapshot back to Estimated mode without deleting financial history. */
    suspend fun clearActiveSnapshot(): Boolean

    /** Marks an unpaid snapshot bill item as paid after the snapshot, reducing unpaid obligations once. */
    suspend fun markSnapshotBillPaid(
        billItemId: Long,
        settledSpendId: Long? = null,
    ): BalanceSnapshot?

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
                val snaps = db.balanceSnapshotDao()
                val existingActive = snaps.active()
                // Starting a new cycle expires an earlier cycle's snapshot (Estimated fallback),
                // while an onboarding snapshot (cycleId == null) attaches to the new cycle.
                if (existingActive != null && existingActive.cycleId != null) {
                    snaps.markAllActiveAs(SnapshotStatus.Expired.key)
                }
                val initialState =
                    when {
                        cycle.waitingForRest -> CycleState.PartialWaiting
                        existingActive != null && existingActive.cycleId == null -> CycleState.ActiveFunded
                        else -> cycle.cycleState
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
                        cycleState = initialState.key,
                        waitingForRest = cycle.waitingForRest,
                    )
                val newId = dao.insert(row)
                if (existingActive != null && existingActive.cycleId == null) {
                    snaps.attachCycle(existingActive.id, newId)
                }
                CycleStart.Started(row.copy(id = newId).toModel())
            }
        }
    }

    override suspend fun updateIncome(
        id: Long,
        actualIncomePaise: Long?,
        bonusChoice: BonusChoice?,
        coverShortfallFromSavings: Boolean,
        waitingForRest: Boolean,
    ): Cycle? {
        require(actualIncomePaise == null || actualIncomePaise >= 0) { "actual income is never negative" }
        val db = database()
        return db.withTransaction {
            val dao = db.cycleDao()
            val existing = dao.byId(id) ?: return@withTransaction null
            dao.setIncomeAdjustment(id, actualIncomePaise, bonusChoice?.key, coverShortfallFromSavings, waitingForRest)
            val activeSnap = db.balanceSnapshotDao().active()
            val nextState =
                when {
                    waitingForRest -> CycleState.PartialWaiting
                    activeSnap != null && (activeSnap.cycleId == null || activeSnap.cycleId == id) -> CycleState.ActiveFunded
                    else -> CycleState.ActiveEstimated
                }
            if (existing.cycleState != nextState.key) {
                dao.setCycleState(id, nextState.key)
            }
            dao.byId(id)?.toModel()
        }
    }

    override suspend fun currentSnapshot(): BalanceSnapshot? {
        val db = database()
        val snap = db.balanceSnapshotDao().active() ?: return null
        val latestCycle = db.cycleDao().latest()
        if (snap.cycleId != null && latestCycle != null && snap.cycleId != latestCycle.id) {
            return null
        }
        return snap.toModel(db.balanceSnapshotDao().billItems(snap.id))
    }

    override suspend fun snapshots(limit: Int): List<BalanceSnapshot> {
        val db = database()
        val dao = db.balanceSnapshotDao()
        return dao.recent(limit.coerceIn(1, 200)).map { row ->
            row.toModel(dao.billItems(row.id))
        }
    }

    override suspend fun snapshotsBefore(
        limit: Int,
        beforeEpochMs: Long,
        beforeId: Long,
    ): List<BalanceSnapshot> {
        val db = database()
        val dao = db.balanceSnapshotDao()
        return dao.recentBefore(beforeEpochMs, beforeId, limit.coerceIn(1, 200)).map { row ->
            row.toModel(dao.billItems(row.id))
        }
    }

    override suspend fun saveSnapshot(snapshot: NewBalanceSnapshot): BalanceSnapshot {
        require(snapshot.reportedBalancePaise >= 0L) { "reported balance cannot be negative" }
        require(snapshot.unpaidBillsIncludedPaise >= 0L) { "unpaid bills cannot be negative" }
        require(snapshot.periodicReservesIncludedPaise >= 0L) { "periodic reserves cannot be negative" }
        require(snapshot.savedInScopePaise >= 0L) { "saved in scope cannot be negative" }
        require(snapshot.plannedGoalCommitmentPaise == null || snapshot.plannedGoalCommitmentPaise >= 0L) {
            "planned goal commitment cannot be negative"
        }
        val now = clock.millis()
        val asOfMs = snapshot.asOfEpochMs ?: now
        val asOfDay = snapshot.asOfDate ?: LocalDate.now(clock)
        val db = database()
        return db.withTransaction {
            val snaps = db.balanceSnapshotDao()
            val prior = snaps.active()
            val latestCycle = db.cycleDao().latest()
            val resolvedCycleId = snapshot.cycleId ?: latestCycle?.id
            snaps.markAllActiveAs(SnapshotStatus.Superseded.key)
            val entity =
                BalanceSnapshotEntity(
                    cycleId = resolvedCycleId,
                    status = SnapshotStatus.Active.key,
                    supersedesSnapshotId = prior?.id,
                    scope = snapshot.scope.key,
                    reportedBalancePaise = snapshot.reportedBalancePaise,
                    asOfEpochMs = asOfMs,
                    asOfEpochDay = asOfDay.toEpochDay(),
                    incomeState = snapshot.incomeState.key,
                    billsState = snapshot.billsState.key,
                    unpaidBillsIncludedPaise = snapshot.unpaidBillsIncludedPaise,
                    periodicReservesIncludedPaise = snapshot.periodicReservesIncludedPaise,
                    savedInScopePaise = snapshot.savedInScopePaise,
                    cycleGoalCommitmentState = snapshot.cycleGoalCommitmentState.key,
                    plannedGoalCommitmentPaise = snapshot.plannedGoalCommitmentPaise,
                    source = snapshot.source.key,
                    note = snapshot.note?.trim()?.ifEmpty { null },
                    createdAtEpochMs = now,
                )
            val newId = snaps.insert(entity)
            if (snapshot.billItems.isNotEmpty()) {
                val items =
                    snapshot.billItems.map { item ->
                        SnapshotBillItemEntity(
                            snapshotId = newId,
                            fixedCostId = item.fixedCostId,
                            nameSnapshot = item.nameSnapshot.trim(),
                            dueAmountPaise = item.dueAmountPaise.coerceAtLeast(0L),
                            status = item.status.key,
                            settledSpendId = null,
                            updatedAtEpochMs = now,
                        )
                    }
                snaps.insertBillItems(items)
            }
            if (resolvedCycleId != null) {
                val c = db.cycleDao().byId(resolvedCycleId)
                if (c != null && !c.waitingForRest) {
                    db.cycleDao().setCycleState(resolvedCycleId, CycleState.ActiveFunded.key)
                }
            }
            entity.copy(id = newId).toModel(snaps.billItems(newId))
        }
    }

    override suspend fun clearActiveSnapshot(): Boolean {
        val db = database()
        return db.withTransaction {
            val snaps = db.balanceSnapshotDao()
            val active = snaps.active() ?: return@withTransaction false
            snaps.markAllActiveAs(SnapshotStatus.Cleared.key)
            val cycleId = active.cycleId ?: db.cycleDao().latest()?.id
            if (cycleId != null) {
                val c = db.cycleDao().byId(cycleId)
                if (c != null && !c.waitingForRest) {
                    db.cycleDao().setCycleState(cycleId, CycleState.ActiveEstimated.key)
                }
            }
            true
        }
    }

    override suspend fun markSnapshotBillPaid(
        billItemId: Long,
        settledSpendId: Long?,
    ): BalanceSnapshot? {
        val now = clock.millis()
        val db = database()
        return db.withTransaction {
            val snaps = db.balanceSnapshotDao()
            val item = snaps.billItemById(billItemId) ?: return@withTransaction null
            val snap = snaps.byId(item.snapshotId) ?: return@withTransaction null
            if (item.status == SnapshotBillStatus.UnpaidIncluded.key) {
                snaps.updateBillItemStatus(
                    id = item.id,
                    status = SnapshotBillStatus.PaidAfterSnapshot.key,
                    settledSpendId = settledSpendId,
                    updatedAtEpochMs = now,
                )
                val nextUnpaid = maxOf(0L, snap.unpaidBillsIncludedPaise - item.dueAmountPaise)
                snaps.setUnpaidTotal(snap.id, nextUnpaid)
            }
            snaps.byId(snap.id)?.let { updated -> updated.toModel(snaps.billItems(updated.id)) }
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
        cycleState = CycleState.fromKey(cycleState) ?: CycleState.ActiveEstimated,
        waitingForRest = waitingForRest,
    )

private fun BalanceSnapshotEntity.toModel(items: List<SnapshotBillItemEntity>) =
    BalanceSnapshot(
        id = id,
        cycleId = cycleId,
        status = SnapshotStatus.fromKey(status) ?: SnapshotStatus.Active,
        supersedesSnapshotId = supersedesSnapshotId,
        scope = BalanceScope.fromKey(scope) ?: BalanceScope.BankPlusCash,
        reportedBalancePaise = reportedBalancePaise,
        asOfEpochMs = asOfEpochMs,
        asOfDate = LocalDate.ofEpochDay(asOfEpochDay),
        incomeState = SnapshotIncomeState.fromKey(incomeState) ?: SnapshotIncomeState.Unknown,
        billsState = SnapshotBillsState.fromKey(billsState) ?: SnapshotBillsState.Unknown,
        unpaidBillsIncludedPaise = unpaidBillsIncludedPaise,
        periodicReservesIncludedPaise = periodicReservesIncludedPaise,
        savedInScopePaise = savedInScopePaise,
        cycleGoalCommitmentState =
            SnapshotGoalCommitmentState.fromKey(cycleGoalCommitmentState)
                ?: SnapshotGoalCommitmentState.Unknown,
        plannedGoalCommitmentPaise = plannedGoalCommitmentPaise,
        source = SnapshotSource.fromKey(source) ?: SnapshotSource.Refresh,
        note = note,
        createdAtEpochMs = createdAtEpochMs,
        billItems =
            items.map { item ->
                SnapshotBillItem(
                    id = item.id,
                    snapshotId = item.snapshotId,
                    fixedCostId = item.fixedCostId,
                    nameSnapshot = item.nameSnapshot,
                    dueAmountPaise = item.dueAmountPaise,
                    status = SnapshotBillStatus.fromKey(item.status) ?: SnapshotBillStatus.UnpaidIncluded,
                    settledSpendId = item.settledSpendId,
                    updatedAtEpochMs = item.updatedAtEpochMs,
                )
            },
    )
