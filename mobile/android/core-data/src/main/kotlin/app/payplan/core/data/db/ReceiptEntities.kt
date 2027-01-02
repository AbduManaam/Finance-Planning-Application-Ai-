package app.payplan.core.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query

/**
 * One saved bill or receipt photo linked to a spend or stored standalone for
 * warranty/reference (FR-106, FR-110, M13). The compressed image lives inside
 * the app-private `receipts/` folder; only metadata and file location are in
 * the encrypted database. Money is integer paise.
 */
@Entity(
    tableName = "receipts",
    indices = [Index("spendId"), Index("capturedOnEpochDay")],
)
data class ReceiptEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val spendId: Long? = null,
    val title: String,
    val merchant: String? = null,
    val amountPaise: Long? = null,
    val category: String? = null,
    val warrantyUntilEpochDay: Long? = null,
    val note: String? = null,
    val filePath: String,
    val fileSizeBytes: Long,
    val capturedOnEpochDay: Long,
    val createdAtEpochMs: Long,
    val detailsJson: String? = null,
)

@Dao
interface ReceiptDao {
    @Insert
    suspend fun insert(row: ReceiptEntity): Long

    @Query("SELECT * FROM receipts WHERE id = :id")
    suspend fun get(id: Long): ReceiptEntity?

    @Query("SELECT * FROM receipts ORDER BY capturedOnEpochDay DESC, id DESC LIMIT :limit")
    suspend fun list(limit: Int): List<ReceiptEntity>

    @Query("SELECT * FROM receipts WHERE spendId = :spendId ORDER BY id DESC")
    suspend fun forSpend(spendId: Long): List<ReceiptEntity>

    @Query(
        "SELECT * FROM receipts WHERE title LIKE :pattern " +
            "OR merchant LIKE :pattern OR category LIKE :pattern OR note LIKE :pattern " +
            "ORDER BY capturedOnEpochDay DESC, id DESC LIMIT :limit",
    )
    suspend fun search(
        pattern: String,
        limit: Int,
    ): List<ReceiptEntity>

    @Query("DELETE FROM receipts WHERE id = :id")
    suspend fun delete(id: Long)
}
