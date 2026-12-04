package app.payplan.core.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import kotlinx.coroutines.flow.Flow

/**
 * One plan. `incomeSourceId` is null for the usual case — one plan for all
 * income — and set when the user plans each income separately (FR-9).
 * Added in schema v4; [mode] in v5.
 *
 * **The partial index is not declared here.** Only one combined plan may ever
 * exist, which in SQLite needs `CREATE UNIQUE INDEX … WHERE incomeSourceId IS
 * NULL`; Room's `@Index` cannot express a `WHERE`, so `MIGRATION_4_5` creates
 * it by hand under a name Room does not manage.
 */
@Entity(
    tableName = "plans",
    foreignKeys = [
        ForeignKey(
            entity = IncomeSourceEntity::class,
            parentColumns = ["id"],
            childColumns = ["incomeSourceId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index(value = ["incomeSourceId"], unique = true)],
)
data class PlanEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val incomeSourceId: Long?,
    /**
     * `combined` or `per_source` (`PlanMode`). v1 writes only `combined`
     * (Q-O); the value is kept on the row so adding per-income plans in Plus
     * needs no migration.
     */
    @ColumnInfo(defaultValue = "'combined'") val mode: String = "combined",
)

/**
 * One chosen rule, kept for history and month-end review (app-spec §5).
 * **Append-only**: the DAO has no update and no delete, so a plan's past is
 * never rewritten. `splitJson` is the engine's own rule JSON, stored exactly
 * as the engine gave it and never read here, so replaying a version means
 * handing the same bytes back to the engine. Added in schema v4.
 */
@Entity(
    tableName = "plan_versions",
    foreignKeys = [
        ForeignKey(
            entity = PlanEntity::class,
            parentColumns = ["id"],
            childColumns = ["planId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [Index("planId")],
)
data class PlanVersionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val planId: Long,
    /** The engine's `RuleID`: r50, r75, r80, jars, custom or zero. */
    val rule: String,
    val splitJson: String,
    /** The day the version starts applying, as an epoch day. */
    val effectiveFromEpochDay: Long,
    /** onboarding, next_month, future_month, mid_month or goal_fix. */
    val createdReason: String,
    val createdAtEpochMs: Long,
    /** The local day it was saved on, for the once-a-day guard (FR-77). */
    val createdOnEpochDay: Long,
)

@Dao
interface PlanDao {
    @Query("SELECT * FROM plans WHERE incomeSourceId IS :incomeSourceId")
    suspend fun forIncome(incomeSourceId: Long?): PlanEntity?

    @Insert
    suspend fun insert(plan: PlanEntity): Long
}

/** Append-only (app-spec §6): insert and read, never update or delete. */
@Dao
interface PlanVersionDao {
    @Insert
    suspend fun insert(version: PlanVersionEntity): Long

    @Query("SELECT * FROM plan_versions WHERE planId = :planId ORDER BY id DESC LIMIT 1")
    fun observeLatest(planId: Long): Flow<PlanVersionEntity?>

    @Query("SELECT * FROM plan_versions WHERE planId = :planId ORDER BY id DESC LIMIT 1")
    suspend fun latest(planId: Long): PlanVersionEntity?

    /** Newest first. */
    @Query("SELECT * FROM plan_versions WHERE planId = :planId ORDER BY id DESC")
    suspend fun history(planId: Long): List<PlanVersionEntity>

    /**
     * FR-77: rule changes already saved today, the first choice in onboarding
     * not counted — that is a choice, not a change.
     */
    @Query(
        "SELECT COUNT(*) FROM plan_versions " +
            "WHERE planId = :planId AND createdOnEpochDay = :epochDay AND createdReason != 'onboarding'",
    )
    suspend fun changesOn(
        planId: Long,
        epochDay: Long,
    ): Int

    /** The last day a rule change was saved, for the message that blocks a second one. */
    @Query(
        "SELECT MAX(createdOnEpochDay) FROM plan_versions " +
            "WHERE planId = :planId AND createdReason != 'onboarding'",
    )
    suspend fun lastChangeDay(planId: Long): Long?
}
