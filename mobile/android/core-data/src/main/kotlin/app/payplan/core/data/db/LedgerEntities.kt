package app.payplan.core.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * One spend (FR-25). Money is integer paise. The bucket is kept by name and
 * kind as the plan showed it when the spend was saved, so changing the rule
 * later never moves an old spend (FR-77: the plan's past stays readable).
 * `source` is `manual` (FR-25), `sms` (FR-27) or `scan` (FR-68); voice comes later (FR-26).
 */
@Entity(tableName = "spends", indices = [Index("spentOnEpochDay")])
data class SpendEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val amountPaise: Long,
    val bucketName: String,
    val bucketKind: String,
    val category: String?,
    val note: String?,
    val spentOnEpochDay: Long,
    val source: String,
    val createdAtEpochMs: Long,
    val paymentMethod: String? = null,
)

@Dao
interface SpendDao {
    @Insert
    suspend fun insert(spend: SpendEntity): Long

    /** Spends from [fromEpochDay] to [toEpochDay], both included, newest first. */
    @Query(
        "SELECT * FROM spends WHERE spentOnEpochDay BETWEEN :fromEpochDay AND :toEpochDay " +
            "ORDER BY spentOnEpochDay DESC, id DESC",
    )
    suspend fun between(
        fromEpochDay: Long,
        toEpochDay: Long,
    ): List<SpendEntity>

    @Query("SELECT * FROM spends WHERE id = :id")
    suspend fun get(id: Long): SpendEntity?

    @Query("DELETE FROM spends WHERE id = :id")
    suspend fun delete(id: Long)
}
