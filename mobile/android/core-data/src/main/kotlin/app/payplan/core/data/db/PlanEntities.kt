package app.payplan.core.data.db

import androidx.room.ColumnInfo
import androidx.room.Dao
import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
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
    @Query("SELECT * FROM goals ORDER BY priority, id")
    fun observeAll(): Flow<List<GoalEntity>>

    @Query("SELECT id FROM goals ORDER BY priority, id")
    suspend fun idsInOrder(): List<Long>

    @Query("SELECT COALESCE(MAX(priority), 0) FROM goals")
    suspend fun maxPriority(): Int

    /** FR-52: a month's Save rollover added to a goal (the engine adds it up). */
    @Query("UPDATE goals SET savedPaise = :savedPaise WHERE id = :id")
    suspend fun setSaved(
        id: Long,
        savedPaise: Long,
    )

    @Query("SELECT priority FROM goals WHERE id = :id")
    suspend fun priorityOf(id: Long): Int?

    @Query("UPDATE goals SET priority = :priority WHERE id = :id")
    suspend fun setPriority(
        id: Long,
        priority: Int,
    )

    @Upsert
    suspend fun upsert(goal: GoalEntity): Long

    @Query("DELETE FROM goals WHERE id = :id")
    suspend fun delete(id: Long)
}
