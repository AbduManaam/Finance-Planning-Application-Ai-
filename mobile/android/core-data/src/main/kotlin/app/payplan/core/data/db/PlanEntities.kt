package app.payplan.core.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Upsert
import kotlinx.coroutines.flow.Flow

/** FR-7, FR-8, FR-9. Added in schema v3. */
@Entity(tableName = "income_sources")
data class IncomeSourceEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val type: String,
    val name: String,
    val amountPaise: Long,
    val frequency: String,
    val payDay: Int?,
    val minimumPaise: Long?,
    val paysFixedCosts: Boolean,
)

/** FR-10–13. Deleting the paying income keeps the cost, unassigned. Added in schema v3. */
@Entity(
    tableName = "fixed_costs",
    foreignKeys = [
        ForeignKey(
            entity = IncomeSourceEntity::class,
            parentColumns = ["id"],
            childColumns = ["paidFromIncomeId"],
            onDelete = ForeignKey.SET_NULL,
        ),
    ],
    indices = [Index("paidFromIncomeId")],
)
data class FixedCostEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val preset: String?,
    val name: String,
    val amountPaise: Long,
    val dueDay: Int,
    val repeatMonths: Int,
    val paidFromIncomeId: Long?,
    val endsOnEpochDay: Long?,
    /** Optional anchor YYYYMM for non-monthly bills (`repeatMonths > 1`) so FR-43 reminders fire on time. */
    val nextDueYearMonth: Int? = null,
)

/** FR-14. `priority` 1 is filled first. Added in schema v3. */
@Entity(tableName = "goals")
data class GoalEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val preset: String?,
    val name: String,
    val targetPaise: Long,
    val savedPaise: Long,
    val targetYearMonth: Int?,
    val priority: Int,
    @ColumnInfo(defaultValue = "active") val status: String = "active",
)

/**
 * Authoritative audit ledger backing every [GoalEntity.savedPaise] balance (v17).
 * Opening balances, manual savings, withdrawals, confirmed month-end rollovers,
 * and immutable compensating corrections are stored in integer paise (`deltaPaise`).
 * [occurredAtEpochMs] stays null when migrated from v16 without an invented date.
 */
@Entity(
    tableName = "goal_contributions",
    foreignKeys = [
        ForeignKey(
            entity = GoalEntity::class,
            parentColumns = ["id"],
            childColumns = ["goalId"],
            onDelete = ForeignKey.RESTRICT,
        ),
        ForeignKey(
            entity = CycleEntity::class,
            parentColumns = ["id"],
            childColumns = ["cycleId"],
            onDelete = ForeignKey.SET_NULL,
        ),
    ],
    indices = [
        Index("goalId"),
        Index("cycleId"),
        Index(value = ["idempotencyKey"], unique = true),
        Index("reversedEntryId"),
    ],
)
data class GoalContributionEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val goalId: Long,
    val cycleId: Long? = null,
    val type: String,
    val source: String,
    val deltaPaise: Long,
    val balanceAfterPaise: Long,
    val occurredAtEpochMs: Long? = null,
    val recordedAtEpochMs: Long,
    val note: String? = null,
    val idempotencyKey: String? = null,
    val sourceRef: String? = null,
    val reversedEntryId: Long? = null,
    /** v18 (ADR-0011): outside_scope | in_scope_earmark | returned_to_scope | none. */
    @ColumnInfo(defaultValue = "outside_scope") val cashImpact: String = "outside_scope",
)

@Dao
interface IncomeSourceDao {
    @Query("SELECT * FROM income_sources ORDER BY id")
    fun observeAll(): Flow<List<IncomeSourceEntity>>

    @Upsert
    suspend fun upsert(income: IncomeSourceEntity): Long

    @Query("DELETE FROM income_sources WHERE id = :id")
    suspend fun delete(id: Long)

    /**
     * FR-9: makes [id] the only income that pays the fixed costs. At most one
     * pays: after the payer is deleted there is none until the user picks one.
     */
    @Query("UPDATE income_sources SET paysFixedCosts = (id = :id)")
    suspend fun setPayer(id: Long)

    @Query("SELECT EXISTS(SELECT 1 FROM income_sources WHERE id = :id)")
    suspend fun exists(id: Long): Boolean
}

@Dao
interface FixedCostDao {
    @Query("SELECT * FROM fixed_costs ORDER BY id")
    fun observeAll(): Flow<List<FixedCostEntity>>

    @Upsert
    suspend fun upsert(cost: FixedCostEntity): Long

    @Query("DELETE FROM fixed_costs WHERE id = :id")
    suspend fun delete(id: Long)
}

@Dao
interface GoalDao {
    @Query("SELECT * FROM goals WHERE status = 'active' ORDER BY priority, id")
    fun observeAll(): Flow<List<GoalEntity>>

    @Query("SELECT * FROM goals ORDER BY priority, id")
    suspend fun allIncludingArchived(): List<GoalEntity>

    @Query("SELECT * FROM goals WHERE id = :id")
    suspend fun byId(id: Long): GoalEntity?

    @Query("SELECT id FROM goals WHERE status = 'active' ORDER BY priority, id")
    suspend fun idsInOrder(): List<Long>

    @Query("SELECT COALESCE(MAX(priority), 0) FROM goals WHERE status = 'active'")
    suspend fun maxPriority(): Int

    /** Sets cached goal balance; must only be written inside the ledger transaction. */
    @Query("UPDATE goals SET savedPaise = :savedPaise WHERE id = :id")
    suspend fun setSaved(
        id: Long,
        savedPaise: Long,
    )

    @Query("UPDATE goals SET status = :status WHERE id = :id")
    suspend fun setStatus(
        id: Long,
        status: String,
    )

    @Query("SELECT priority FROM goals WHERE id = :id")
    suspend fun priorityOf(id: Long): Int?

    @Query("UPDATE goals SET priority = :priority WHERE id = :id")
    suspend fun setPriority(
        id: Long,
        priority: Int,
    )

    @Query("SELECT COUNT(*) FROM month_reviews WHERE goalId = :goalId")
    suspend fun reviewCountForGoal(goalId: Long): Int

    @Upsert
    suspend fun upsert(goal: GoalEntity): Long

    @Query("DELETE FROM goals WHERE id = :id")
    suspend fun delete(id: Long)
}

@Dao
interface GoalContributionDao {
    @Insert
    suspend fun insert(entry: GoalContributionEntity): Long

    @Query("SELECT * FROM goal_contributions WHERE goalId = :goalId ORDER BY recordedAtEpochMs DESC, id DESC LIMIT :limit")
    suspend fun forGoal(
        goalId: Long,
        limit: Int,
    ): List<GoalContributionEntity>

    @Query("SELECT * FROM goal_contributions ORDER BY recordedAtEpochMs DESC, id DESC LIMIT :limit")
    suspend fun recentAll(limit: Int): List<GoalContributionEntity>

    @Query(
        "SELECT * FROM goal_contributions WHERE goalId = :goalId AND " +
            "(recordedAtEpochMs < :beforeMs OR (recordedAtEpochMs = :beforeMs AND id < :beforeId)) " +
            "ORDER BY recordedAtEpochMs DESC, id DESC LIMIT :limit",
    )
    suspend fun forGoalBefore(
        goalId: Long,
        beforeMs: Long,
        beforeId: Long,
        limit: Int,
    ): List<GoalContributionEntity>

    @Query(
        "SELECT * FROM goal_contributions WHERE " +
            "(recordedAtEpochMs < :beforeMs OR (recordedAtEpochMs = :beforeMs AND id < :beforeId)) " +
            "ORDER BY recordedAtEpochMs DESC, id DESC LIMIT :limit",
    )
    suspend fun recentAllBefore(
        beforeMs: Long,
        beforeId: Long,
        limit: Int,
    ): List<GoalContributionEntity>

    @Query("SELECT * FROM goal_contributions WHERE id = :id")
    suspend fun byId(id: Long): GoalContributionEntity?

    @Query("SELECT * FROM goal_contributions WHERE idempotencyKey = :key LIMIT 1")
    suspend fun byIdempotencyKey(key: String): GoalContributionEntity?

    @Query("SELECT * FROM goal_contributions WHERE reversedEntryId = :entryId LIMIT 1")
    suspend fun reversalOf(entryId: Long): GoalContributionEntity?

    @Query("SELECT COUNT(*) FROM goal_contributions WHERE goalId = :goalId")
    suspend fun countForGoal(goalId: Long): Int

    @Query("SELECT COALESCE(SUM(deltaPaise), 0) FROM goal_contributions WHERE cycleId = :cycleId")
    suspend fun netForCycleAll(cycleId: Long): Long

    @Query("SELECT COALESCE(SUM(deltaPaise), 0) FROM goal_contributions WHERE cycleId = :cycleId AND goalId = :goalId")
    suspend fun netForCycleGoal(
        cycleId: Long,
        goalId: Long,
    ): Long

    @Query(
        "SELECT COALESCE(SUM(CASE WHEN deltaPaise > 0 THEN deltaPaise ELSE 0 END), 0) " +
            "FROM goal_contributions WHERE cycleId = :cycleId",
    )
    suspend fun contributedForCycleAll(cycleId: Long): Long

    @Query(
        "SELECT COALESCE(SUM(CASE WHEN deltaPaise > 0 THEN deltaPaise ELSE 0 END), 0) " +
            "FROM goal_contributions WHERE cycleId = :cycleId AND goalId = :goalId",
    )
    suspend fun contributedForCycleGoal(
        cycleId: Long,
        goalId: Long,
    ): Long

    @Query(
        "SELECT COALESCE(SUM(CASE WHEN deltaPaise < 0 THEN -deltaPaise ELSE 0 END), 0) " +
            "FROM goal_contributions WHERE cycleId = :cycleId",
    )
    suspend fun withdrawnForCycleAll(cycleId: Long): Long

    @Query(
        "SELECT COALESCE(SUM(CASE WHEN deltaPaise < 0 THEN -deltaPaise ELSE 0 END), 0) " +
            "FROM goal_contributions WHERE cycleId = :cycleId AND goalId = :goalId",
    )
    suspend fun withdrawnForCycleGoal(
        cycleId: Long,
        goalId: Long,
    ): Long
}
