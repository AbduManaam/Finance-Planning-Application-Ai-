package app.payplan.core.data.db

import androidx.room.Dao
import androidx.room.Entity
import androidx.room.Index
import androidx.room.Insert
import androidx.room.PrimaryKey
import androidx.room.Query
import androidx.room.Update

/**
 * One Scan & Pay hand-off to the user's own UPI app (FR-68 to FR-70). PayPlan
 * never pays: this row only remembers what the user meant to pay, so the
 * spend can be added once they say it went through and matched to the bank
 * SMS later. Money is integer paise.
 *
 * Kept: the amount, the payee's name as the QR gave it, the bucket, and the
 * time of the hand-off. Never the QR text, the payee's UPI ID or anything the
 * UPI app returns (FR-29 spirit: keep only what the plan needs).
 *
 * `status`: opened (handed to the UPI app, no answer yet), pending (the user
 * said they paid; a spend was added and waits for the bank SMS), matched (a
 * bank SMS confirmed it, FR-70), cancelled (not paid, or the spend was
 * removed later).
 */
@Entity(
    tableName = "scan_payments",
    indices = [Index("status"), Index("spendId")],
)
data class ScanPaymentEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val payeeName: String?,
    val amountPaise: Long,
    val bucketName: String,
    val bucketKind: String,
    val category: String?,
    val status: String,
    /** The spend added when the user said they paid. */
    val spendId: Long? = null,
    /** The bank SMS that confirmed it. */
    val smsId: Long? = null,
    val handedOffAtEpochMs: Long,
    val decidedAtEpochMs: Long? = null,
)

@Dao
interface ScanPaymentDao {
    @Insert
    suspend fun insert(row: ScanPaymentEntity): Long

    @Update
    suspend fun update(row: ScanPaymentEntity)

    @Query("SELECT * FROM scan_payments WHERE id = :id")
    suspend fun get(id: Long): ScanPaymentEntity?

    @Query("SELECT * FROM scan_payments ORDER BY handedOffAtEpochMs DESC, id DESC LIMIT :limit")
    suspend fun recent(limit: Int): List<ScanPaymentEntity>

    @Query(
        "SELECT * FROM scan_payments WHERE " +
            "(handedOffAtEpochMs < :beforeMs OR (handedOffAtEpochMs = :beforeMs AND id < :beforeId)) " +
            "ORDER BY handedOffAtEpochMs DESC, id DESC LIMIT :limit",
    )
    suspend fun recentBefore(
        beforeMs: Long,
        beforeId: Long,
        limit: Int,
    ): List<ScanPaymentEntity>

    @Query("SELECT * FROM scan_payments WHERE spendId = :spendId LIMIT 1")
    suspend fun bySpend(spendId: Long): ScanPaymentEntity?

    @Query("SELECT * FROM scan_payments WHERE smsId = :smsId LIMIT 1")
    suspend fun bySms(smsId: Long): ScanPaymentEntity?

    /**
     * The oldest payment still waiting for its bank SMS that this debit can
     * confirm: same amount, handed off no later than [sentAtEpochMs] plus a
     * little clock skew, and no earlier than [windowMs] before it.
     */
    @Query(
        "SELECT * FROM scan_payments WHERE status = 'pending' AND amountPaise = :amountPaise " +
            "AND handedOffAtEpochMs BETWEEN :sentAtEpochMs - :windowMs AND :sentAtEpochMs + :skewMs " +
            "ORDER BY handedOffAtEpochMs, id LIMIT 1",
    )
    suspend fun waitingFor(
        amountPaise: Long,
        sentAtEpochMs: Long,
        windowMs: Long,
        skewMs: Long,
    ): ScanPaymentEntity?
}
