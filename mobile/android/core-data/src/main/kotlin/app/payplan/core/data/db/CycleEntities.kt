package app.payplan.core.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * One plan month (FR-36): from the day the salary was seen or confirmed to
 * the day before the next pay day. The engine builds it (`cycle`); this row
 * only keeps it. One row per scheduled pay date.
 */
@Entity(tableName = "cycles", indices = [Index(value = ["scheduledEpochDay"], unique = true)])
data class CycleEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val scheduledEpochDay: Long,
    val startEpochDay: Long,
    val endEpochDay: Long,
    /** The first month, joined part-way: its amounts are shared by the days left. */
    val partial: Boolean,
    val createdAtEpochMs: Long,
    /** v15 (FR-39): actual salary received for this cycle; usual salary stays unchanged. */
    val actualIncomePaise: Long? = null,
    /** v15 (FR-39): `goals`, `spend`, or `ignore` when actual salary > expected. */
    val bonusChoice: String? = null,
    /** v15 (FR-40): true when user covers a fixed-cost shortfall from own savings outside the app. */
    @ColumnInfo(defaultValue = "0") val coverShortfallFromSavings: Boolean = false,
    /** v18 (ADR-0011): explicit cycle lifecycle state. */
    @ColumnInfo(defaultValue = "active_estimated") val cycleState: String = "active_estimated",
    /** v18 (ADR-0011): true when user started cycle with part 1 of split salary and is awaiting part 2. */
    @ColumnInfo(defaultValue = "0") val waitingForRest: Boolean = false,
)

@Dao
interface CycleDao {
    @Query("SELECT * FROM cycles ORDER BY scheduledEpochDay DESC LIMIT 1")
    suspend fun latest(): CycleEntity?

    @Query("SELECT * FROM cycles WHERE id = :id")
    suspend fun byId(id: Long): CycleEntity?

    /** The month before the one for [scheduledEpochDay]: the one to review (FR-51). */
    @Query("SELECT * FROM cycles WHERE scheduledEpochDay < :scheduledEpochDay ORDER BY scheduledEpochDay DESC LIMIT 1")
    suspend fun before(scheduledEpochDay: Long): CycleEntity?

    @Insert
    suspend fun insert(cycle: CycleEntity): Long

    /** FR-38: an early salary closes the previous cycle the day before. */
    @Query("UPDATE cycles SET endEpochDay = :endEpochDay WHERE id = :id")
    suspend fun setEnd(
        id: Long,
        endEpochDay: Long,
    )

    /** FR-39, FR-40: stores this cycle's actual salary, bonus choice, or shortfall savings decision. */
    @Query(
        "UPDATE cycles SET actualIncomePaise = :actualIncomePaise, bonusChoice = :bonusChoice, " +
            "coverShortfallFromSavings = :coverShortfallFromSavings, waitingForRest = :waitingForRest WHERE id = :id",
    )
    suspend fun setIncomeAdjustment(
        id: Long,
        actualIncomePaise: Long?,
        bonusChoice: String?,
        coverShortfallFromSavings: Boolean,
        waitingForRest: Boolean = false,
    )

    @Query("UPDATE cycles SET cycleState = :cycleState WHERE id = :id")
    suspend fun setCycleState(
        id: Long,
        cycleState: String,
    )
}

/**
 * Append-only user-reported available money snapshot (v18, ADR-0011).
 * Distinguishes unknown (no active row) from confirmed ₹0 (`reportedBalancePaise == 0`).
 */
@Entity(
    tableName = "balance_snapshots",
    foreignKeys = [
        ForeignKey(
            entity = CycleEntity::class,
            parentColumns = ["id"],
            childColumns = ["cycleId"],
            onDelete = ForeignKey.SET_NULL,
        ),
    ],
    indices = [Index("cycleId"), Index("status")],
)
data class BalanceSnapshotEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val cycleId: Long? = null,
    val status: String,
    val supersedesSnapshotId: Long? = null,
    val scope: String,
    val reportedBalancePaise: Long,
    val asOfEpochMs: Long,
    val asOfEpochDay: Long,
    val incomeState: String,
    val billsState: String,
    val unpaidBillsIncludedPaise: Long,
    val periodicReservesIncludedPaise: Long,
    val savedInScopePaise: Long,
    val cycleGoalCommitmentState: String,
    val plannedGoalCommitmentPaise: Long? = null,
    val source: String,
    val note: String? = null,
    val createdAtEpochMs: Long,
)

/** Per-fixed-cost commitment state captured with a balance snapshot (v18, ADR-0011). */
@Entity(
    tableName = "snapshot_bill_items",
    foreignKeys = [
        ForeignKey(
            entity = BalanceSnapshotEntity::class,
            parentColumns = ["id"],
            childColumns = ["snapshotId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = FixedCostEntity::class,
            parentColumns = ["id"],
            childColumns = ["fixedCostId"],
            onDelete = ForeignKey.SET_NULL,
        ),
    ],
    indices = [Index("snapshotId"), Index("fixedCostId")],
)
data class SnapshotBillItemEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val snapshotId: Long,
    val fixedCostId: Long? = null,
    val nameSnapshot: String,
    val dueAmountPaise: Long,
    val status: String,
    val settledSpendId: Long? = null,
    val updatedAtEpochMs: Long,
)

@Dao
interface BalanceSnapshotDao {
    @Query("SELECT * FROM balance_snapshots WHERE status = 'active' ORDER BY asOfEpochMs DESC, id DESC LIMIT 1")
    suspend fun active(): BalanceSnapshotEntity?

    @Query("SELECT * FROM balance_snapshots WHERE id = :id")
    suspend fun byId(id: Long): BalanceSnapshotEntity?

    @Query("SELECT * FROM balance_snapshots ORDER BY asOfEpochMs DESC, id DESC LIMIT :limit")
    suspend fun recent(limit: Int): List<BalanceSnapshotEntity>

    @Query(
        "SELECT * FROM balance_snapshots WHERE " +
            "(asOfEpochMs < :beforeMs OR (asOfEpochMs = :beforeMs AND id < :beforeId)) " +
            "ORDER BY asOfEpochMs DESC, id DESC LIMIT :limit",
    )
    suspend fun recentBefore(
        beforeMs: Long,
        beforeId: Long,
        limit: Int,
    ): List<BalanceSnapshotEntity>

    @Insert
    suspend fun insert(snapshot: BalanceSnapshotEntity): Long

    @Query("UPDATE balance_snapshots SET status = :status WHERE status = 'active'")
    suspend fun markAllActiveAs(status: String)

    @Query("UPDATE balance_snapshots SET cycleId = :cycleId WHERE id = :id")
    suspend fun attachCycle(
        id: Long,
        cycleId: Long,
    )

    @Query("UPDATE balance_snapshots SET unpaidBillsIncludedPaise = :unpaidPaise WHERE id = :id")
    suspend fun setUnpaidTotal(
        id: Long,
        unpaidPaise: Long,
    )

    @Query("SELECT * FROM snapshot_bill_items WHERE snapshotId = :snapshotId ORDER BY id ASC")
    suspend fun billItems(snapshotId: Long): List<SnapshotBillItemEntity>

    @Query("SELECT * FROM snapshot_bill_items WHERE id = :id")
    suspend fun billItemById(id: Long): SnapshotBillItemEntity?

    @Insert
    suspend fun insertBillItems(items: List<SnapshotBillItemEntity>): List<Long>

    @Query(
        "UPDATE snapshot_bill_items SET status = :status, settledSpendId = :settledSpendId, updatedAtEpochMs = :updatedAtEpochMs " +
            "WHERE id = :id",
    )
    suspend fun updateBillItemStatus(
        id: Long,
        status: String,
        settledSpendId: Long?,
        updatedAtEpochMs: Long,
    )
}

/**
 * A month's closing review (FR-51, FR-52): what was left of Spend and where
 * it went. One row per month; written once, never edited.
 */
@Entity(tableName = "month_reviews", indices = [Index(value = ["cycleId"], unique = true)])
data class MonthReviewEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val cycleId: Long,
    /** Spend left at the month's end; below zero when overspent. */
    val unspentPaise: Long,
    /** `save` (default) or `next_spend` (FR-52). */
    val rolloverTo: String,
    val toSavePaise: Long,
    val toNextSpendPaise: Long,
    /** The goal the Save rollover was added to, if any. */
    val goalId: Long?,
    val createdAtEpochMs: Long,
    /** v17: true only when the user explicitly confirmed setting aside the rollover externally. */
    @ColumnInfo(defaultValue = "0") val rolloverConfirmed: Boolean = false,
)

@Dao
interface MonthReviewDao {
    @Query("SELECT * FROM month_reviews WHERE cycleId = :cycleId")
    suspend fun forCycle(cycleId: Long): MonthReviewEntity?

    @Insert
    suspend fun insert(review: MonthReviewEntity): Long
}
