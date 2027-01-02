package app.payplan.core.data.scanpay

import androidx.room.withTransaction
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.ScanPaymentEntity
import app.payplan.core.data.db.SpendEntity
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendProblem
import app.payplan.core.data.ledger.SpendSource
import app.payplan.core.data.sms.SmsStatus
import java.time.Clock
import java.time.Instant
import java.time.LocalDate

/** See ScanPaymentEntity for what each status means. */
enum class ScanStatus(
    val key: String,
) {
    Opened("opened"),
    Pending("pending"),
    Matched("matched"),
    Cancelled("cancelled"),
    ;

    companion object {
        fun fromKey(key: String): ScanStatus = entries.firstOrNull { it.key == key } ?: Cancelled
    }
}

/** What the user is about to pay in their UPI app. Money is integer paise. */
data class ScanStart(
    val payeeName: String?,
    val amountPaise: Long,
    val bucketName: String,
    val bucketKind: BucketKind,
    val category: String?,
) {
    /** The same checks as a typed spend, plus the payee name's length. */
    fun validate(): List<SpendProblem> {
        val problems =
            Spend(
                amountPaise = amountPaise,
                bucketName = bucketName,
                bucketKind = bucketKind,
                category = category,
                spentOn = LocalDate.ofEpochDay(0),
            ).validate().toMutableList()
        if ((payeeName?.length ?: 0) > Spend.MAX_NAME && SpendProblem.TextTooLong !in problems) {
            problems += SpendProblem.TextTooLong
        }
        return problems
    }
}

data class ScanPayment(
    val id: Long,
    val payeeName: String?,
    val amountPaise: Long,
    val bucketName: String,
    val bucketKind: BucketKind,
    val category: String?,
    val status: ScanStatus,
    val spendId: Long?,
    val handedOffAtEpochMs: Long,
)

/** The payment was answered already (say, on another screen), or never existed. */
class ScanAnswerRejected(
    message: String,
) : IllegalStateException(message)

/**
 * Scan & Pay hand-offs (FR-68 to FR-70). PayPlan never makes the payment
 * (FR-101): [start] is recorded just before the UPI app opens, and only the
 * user's "I paid" in [confirm] adds the spend. A bank SMS then confirms it,
 * here if it already arrived, otherwise when SmsInbox.capture records it.
 */
interface ScanPayments {
    /** Records a hand-off about to happen; returns its id. Validate first. */
    suspend fun start(start: ScanStart): Long

    /**
     * The user's answer after the UPI app: [paid] adds the spend (dated the
     * day of the hand-off) and matches a bank SMS that is already waiting.
     */
    suspend fun confirm(
        id: Long,
        paid: Boolean,
    ): ScanPayment

    /** The latest hand-offs, newest first. */
    suspend fun recent(): List<ScanPayment>

    /** Bounded keyset page of hand-offs, newest first. */
    suspend fun recentBefore(
        limit: Int = 50,
        beforeEpochMs: Long? = null,
        beforeId: Long? = null,
    ): List<ScanPayment> = emptyList()
}

class LocalScanPayments(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : ScanPayments {
    override suspend fun start(start: ScanStart): Long {
        require(start.validate().isEmpty()) { "validate a scan payment before saving it" }
        return database().scanPaymentDao().insert(
            ScanPaymentEntity(
                payeeName = start.payeeName?.trim()?.ifEmpty { null },
                amountPaise = start.amountPaise,
                bucketName = start.bucketName.trim(),
                bucketKind = start.bucketKind.key,
                category = start.category?.trim()?.ifEmpty { null },
                status = ScanStatus.Opened.key,
                handedOffAtEpochMs = clock.millis(),
            ),
        )
    }

    override suspend fun confirm(
        id: Long,
        paid: Boolean,
    ): ScanPayment {
        val db = database()
        return db.withTransaction {
            val dao = db.scanPaymentDao()
            val row = dao.get(id) ?: throw ScanAnswerRejected("no such payment")
            if (row.status != ScanStatus.Opened.key) throw ScanAnswerRejected("already answered")
            val now = clock.millis()
            if (!paid) {
                val cancelled = row.copy(status = ScanStatus.Cancelled.key, decidedAtEpochMs = now)
                dao.update(cancelled)
                return@withTransaction cancelled.toModel()
            }
            val spendId =
                db.spendDao().insert(
                    SpendEntity(
                        amountPaise = row.amountPaise,
                        bucketName = row.bucketName,
                        bucketKind = row.bucketKind,
                        category = row.category,
                        note = row.payeeName,
                        spentOnEpochDay =
                            Instant
                                .ofEpochMilli(row.handedOffAtEpochMs)
                                .atZone(clock.zone)
                                .toLocalDate()
                                .toEpochDay(),
                        source = SpendSource.Scan.key,
                        createdAtEpochMs = now,
                        paymentMethod = PaymentMethod.Upi.key,
                    ),
                )
            // The bank SMS may have come in while the user was still in the UPI app.
            val sms =
                db.smsTransactionDao().findDebit(
                    amountPaise = row.amountPaise,
                    accountLast4 = null,
                    counterparty = null,
                    statuses = listOf(SmsStatus.Pending.key, SmsStatus.Later.key),
                    fromEpochMs = row.handedOffAtEpochMs - SKEW_MS,
                    toEpochMs = minOf(row.handedOffAtEpochMs + MATCH_WINDOW_MS, now + SKEW_MS),
                )
            val answered =
                if (sms == null) {
                    row.copy(status = ScanStatus.Pending.key, spendId = spendId, decidedAtEpochMs = now)
                } else {
                    db.smsTransactionDao().update(sms.copy(status = SmsStatus.Tracked.key, spendId = spendId, decidedAtEpochMs = now))
                    row.copy(status = ScanStatus.Matched.key, spendId = spendId, smsId = sms.id, decidedAtEpochMs = now)
                }
            dao.update(answered)
            answered.toModel()
        }
    }

    override suspend fun recent(): List<ScanPayment> = database().scanPaymentDao().recent(LIST_LIMIT).map { it.toModel() }

    override suspend fun recentBefore(
        limit: Int,
        beforeEpochMs: Long?,
        beforeId: Long?,
    ): List<ScanPayment> {
        val bounded = limit.coerceIn(1, LIST_LIMIT)
        val dao = database().scanPaymentDao()
        val rows =
            if (beforeEpochMs != null && beforeId != null) {
                dao.recentBefore(beforeEpochMs, beforeId, bounded)
            } else {
                dao.recent(bounded)
            }
        return rows.map { it.toModel() }
    }

    companion object {
        const val LIST_LIMIT = 50

        /** A bank SMS confirms a payment handed off up to 3 days before it. */
        const val MATCH_WINDOW_MS = 3L * 24 * 60 * 60 * 1000

        /** The SMS time and the phone clock can differ a little. */
        const val SKEW_MS = 2L * 60 * 1000
    }
}

/**
 * The spend a Scan & Pay payment added was removed (on Home, or by a failed
 * or reversed payment SMS): the payment no longer counts. Call inside the
 * caller's transaction.
 */
internal suspend fun PayPlanDatabase.scanSpendRemoved(
    spendId: Long,
    now: Long,
) {
    val dao = scanPaymentDao()
    val row = dao.bySpend(spendId) ?: return
    dao.update(row.copy(status = ScanStatus.Cancelled.key, spendId = null, decidedAtEpochMs = now))
}

/**
 * A new bank debit confirms the oldest payment waiting for it (FR-70).
 * Returns that payment, or null; the caller links the SMS to its spend.
 */
internal suspend fun PayPlanDatabase.scanWaitingFor(
    amountPaise: Long,
    sentAtEpochMs: Long,
): ScanPaymentEntity? =
    scanPaymentDao().waitingFor(
        amountPaise = amountPaise,
        sentAtEpochMs = sentAtEpochMs,
        windowMs = LocalScanPayments.MATCH_WINDOW_MS,
        skewMs = LocalScanPayments.SKEW_MS,
    )

/** The SMS that matched a payment was taken back: the payment waits for another one. */
internal suspend fun PayPlanDatabase.scanSmsUnmatched(smsId: Long) {
    val dao = scanPaymentDao()
    val row = dao.bySms(smsId) ?: return
    dao.update(row.copy(status = ScanStatus.Pending.key, smsId = null))
}

private fun ScanPaymentEntity.toModel() =
    ScanPayment(
        id = id,
        payeeName = payeeName,
        amountPaise = amountPaise,
        bucketName = bucketName,
        bucketKind = BucketKind.fromKey(bucketKind) ?: BucketKind.Spend,
        category = category,
        status = ScanStatus.fromKey(status),
        spendId = spendId,
        handedOffAtEpochMs = handedOffAtEpochMs,
    )
