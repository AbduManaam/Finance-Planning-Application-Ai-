package app.payplan.core.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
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
            "coverShortfallFromSavings = :coverShortfallFromSavings WHERE id = :id",
    )
    suspend fun setIncomeAdjustment(
        id: Long,
        actualIncomePaise: Long?,
        bonusChoice: String?,
        coverShortfallFromSavings: Boolean,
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
