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
    /** v18 (ADR-0011): links a spend already reflected in a snapshot so it never deducts twice. */
    val includedInSnapshotId: Long? = null,
)

@Dao
interface SpendDao {
    @Insert
    suspend fun insert(spend: SpendEntity): Long

    @Query("UPDATE spends SET includedInSnapshotId = :snapshotId WHERE id = :id")
    suspend fun setIncludedInSnapshot(
        id: Long,
        snapshotId: Long?,
    )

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

    /**
     * Oldest/closest manual or voice spend matching an incoming bank debit SMS
     * within ±2 hours that has not already been linked to an SMS (FR-34).
     * Explicit Cash spends are excluded so cash purchases never merge with bank debits.
     */
    @Query(
        "SELECT * FROM spends WHERE amountPaise = :amountPaise AND source = 'manual' " +
            "AND (paymentMethod IS NULL OR paymentMethod != 'cash') " +
            "AND createdAtEpochMs BETWEEN :fromEpochMs AND :toEpochMs " +
            "AND id NOT IN (SELECT spendId FROM sms_transactions WHERE spendId IS NOT NULL) " +
            "ORDER BY ABS(createdAtEpochMs - :targetEpochMs) ASC, id ASC LIMIT 1",
    )
    suspend fun findMergeCandidate(
        amountPaise: Long,
        fromEpochMs: Long,
        toEpochMs: Long,
        targetEpochMs: Long,
    ): SpendEntity?

    /** Cash-paid spends from [fromEpochDay] onward, used to balance the ATM Cash Wallet (FR-35). */
    @Query(
        "SELECT * FROM spends WHERE paymentMethod = 'cash' AND spentOnEpochDay >= :fromEpochDay " +
            "ORDER BY spentOnEpochDay DESC, id DESC",
    )
    suspend fun cashSpendsSince(fromEpochDay: Long): List<SpendEntity>

    @Query("DELETE FROM spends WHERE id = :id")
    suspend fun delete(id: Long)
}
