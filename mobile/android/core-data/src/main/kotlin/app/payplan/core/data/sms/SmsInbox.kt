package app.payplan.core.data.sms

import androidx.room.withTransaction
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.SmsAccountEntity
import app.payplan.core.data.db.SmsRuleEntity
import app.payplan.core.data.db.SmsSettingsEntity
import app.payplan.core.data.db.SmsTransactionEntity
import app.payplan.core.data.db.SpendEntity
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendSource
import app.payplan.core.data.scanpay.ScanStatus
import app.payplan.core.data.scanpay.scanSmsUnmatched
import app.payplan.core.data.scanpay.scanSpendRemoved
import app.payplan.core.data.scanpay.scanWaitingFor
import java.time.Clock
import java.time.Instant
import java.time.LocalDate

enum class SmsDirection(
    val key: String,
) {
    Debit("debit"),
    Credit("credit"),
    ;

    companion object {
        fun fromKey(key: String?): SmsDirection? = entries.firstOrNull { it.key == key }
    }
}

enum class SmsKind(
    val key: String,
) {
    Normal("normal"),
    Refund("refund"),
    Reversal("reversal"),
    Failed("failed"),
    ;

    companion object {
        fun fromKey(key: String?): SmsKind? = entries.firstOrNull { it.key == key }
    }
}

/** See SmsTransactionEntity for what each status means. */
enum class SmsStatus(
    val key: String,
) {
    Pending("pending"),
    Later("later"),
    Tracked("tracked"),
    Ignored("ignored"),
    Income("income"),
    NotInPlan("not_in_plan"),
    Cancelled("cancelled"),
    Done("done"),
    Unsorted("unsorted"),
    ;

    companion object {
        fun fromKey(key: String): SmsStatus = entries.firstOrNull { it.key == key } ?: Ignored
    }
}

/**
 * What the parser read from one SMS. [direction] null means a bank SMS the
 * rules could not read (unsorted, NFR-6); then amount and kind are null too.
 */
data class CapturedSms(
    val smsHash: String,
    val direction: SmsDirection?,
    val kind: SmsKind?,
    val amountPaise: Long?,
    val counterparty: String?,
    val accountLast4: String?,
    val sentAtEpochMs: Long,
)

/** One SMS money movement and the user's answer for it. Never the SMS text. */
data class SmsTxn(
    val id: Long,
    val direction: SmsDirection?,
    val kind: SmsKind?,
    val amountPaise: Long?,
    val counterparty: String?,
    val accountLast4: String?,
    val sentAtEpochMs: Long,
    val status: SmsStatus,
    /** The spend it added (tracked) or would remove (refund, reversal, failed). */
    val spendId: Long?,
    /** That spend, when it still exists: shows which bucket a refund goes back to. */
    val spend: Spend?,
    val incomeSourceId: Long?,
)

sealed interface CaptureOutcome {
    /** Already recorded (same hash): the receiver and the catch-up both saw it. */
    data object Duplicate : CaptureOutcome

    /** SMS tracking is off: nothing was stored. */
    data object Disabled : CaptureOutcome

    data class Recorded(
        val txn: SmsTxn,
    ) : CaptureOutcome
}

data class SmsAccount(
    val last4: String,
    val tracked: Boolean,
)

data class SmsRule(
    val id: Long,
    val match: String,
)

data class SmsSettings(
    val enabled: Boolean,
    val askAfter: LocalDate?,
    val readUpToEpochMs: Long,
)

/** Why an answer could not be applied: the item changed meanwhile, or a bad spend. */
class SmsAnswerRejected(
    message: String,
) : IllegalStateException(message)

/**
 * Bank SMS money movements and the user's answers (FR-27 to FR-31, FR-78).
 * Nothing enters the plan without the user's tap: [capture] only records;
 * spends are added or removed by [track], [applyMatch] and [undo].
 */
interface SmsInbox {
    suspend fun settings(): SmsSettings

    /** The user's choice on the disclosure screen or in Settings. */
    suspend fun setEnabled(enabled: Boolean)

    /** "Not now": ask again on [day]. */
    suspend fun askAfter(day: LocalDate)

    /** Moves the catch-up mark forward only (FR-78). */
    suspend fun markReadUpTo(epochMs: Long)

    /** Account last 4 digits the user owns, for the parser's own-transfer check. */
    suspend fun ownAccounts(): Set<String>

    /**
     * Records one parsed SMS. Debits and credits wait for the user. A failed
     * or reversed payment cancels a debit the user has not answered yet; if
     * that debit is already a spend, it waits for the user instead, because
     * the plan never changes without a tap. A debit that a Scan & Pay
     * payment is waiting for is tracked to that payment's spend, which the
     * user's "I paid" already added (FR-70).
     */
    suspend fun capture(sms: CapturedSms): CaptureOutcome

    /** Items waiting for the user, newest first: pending and "Ask me later". */
    suspend fun waiting(): List<SmsTxn>

    /** Answered items, newest first, so the user can undo (app-spec §5A). */
    suspend fun answered(): List<SmsTxn>

    suspend fun pendingCount(): Int

    suspend fun unsortedCount(): Int

    /** Adds a pending debit to a bucket as a spend dated the day of the SMS (UC-2). Returns the spend id. */
    suspend fun track(
        id: Long,
        bucketName: String,
        bucketKind: BucketKind,
        category: String?,
    ): Long

    /** "Don't track" (FR-31); [always] also ignores this counterparty from now on. */
    suspend fun dontTrack(
        id: Long,
        always: Boolean,
    )

    /** A credit is income from [incomeSourceId] (FR-30). */
    suspend fun markIncome(
        id: Long,
        incomeSourceId: Long,
    )

    /** A credit is "Not part of my plan" (FR-30). */
    suspend fun notInPlan(
        id: Long,
        always: Boolean,
    )

    /** "Ask me later": the item waits in the unsorted list. */
    suspend fun later(id: Long)

    /**
     * Applies a refund, reversal or failed payment to the spend it undoes:
     * that spend is removed, so its bucket gets the money back (FR-31).
     */
    suspend fun applyMatch(id: Long)

    /** Takes an answer back; a tracked spend is removed again. */
    suspend fun undo(id: Long)

    /** The user deleted a spend on Home: its SMS no longer counts as tracked, nor its Scan & Pay payment. */
    suspend fun spendDeleted(spendId: Long)

    suspend fun accounts(): List<SmsAccount>

    suspend fun setAccountTracked(
        last4: String,
        tracked: Boolean,
    )

    suspend fun rules(): List<SmsRule>

    suspend fun deleteRule(id: Long)
}

/** [SmsInbox] on the encrypted on-phone database. Amounts are stored and compared as given, never worked out here. */
class LocalSmsInbox(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : SmsInbox {
    override suspend fun settings(): SmsSettings {
        val s = database().smsSettingsDao().get()
        return SmsSettings(
            enabled = s?.enabled ?: false,
            askAfter = s?.askAfterEpochDay?.let(LocalDate::ofEpochDay),
            readUpToEpochMs = s?.readUpToEpochMs ?: 0,
        )
    }

    override suspend fun setEnabled(enabled: Boolean) = updateSettings { it.copy(enabled = enabled, askAfterEpochDay = null) }

    override suspend fun askAfter(day: LocalDate) = updateSettings { it.copy(askAfterEpochDay = day.toEpochDay()) }

    override suspend fun markReadUpTo(epochMs: Long) =
        updateSettings { if (epochMs > it.readUpToEpochMs) it.copy(readUpToEpochMs = epochMs) else it }

    private suspend fun updateSettings(change: (SmsSettingsEntity) -> SmsSettingsEntity) {
        val db = database()
        db.withTransaction {
            val dao = db.smsSettingsDao()
            dao.upsert(change(dao.get() ?: SmsSettingsEntity(enabled = false, askAfterEpochDay = null)))
        }
    }

    override suspend fun ownAccounts(): Set<String> = database().smsAccountDao().all().map { it.last4 }.toSet()

    override suspend fun capture(sms: CapturedSms): CaptureOutcome {
        val db = database()
        return db.withTransaction {
            val settings = db.smsSettingsDao().get()
            if (settings == null || !settings.enabled) return@withTransaction CaptureOutcome.Disabled
            val txns = db.smsTransactionDao()
            val now = clock.millis()
            sms.accountLast4?.let { db.smsAccountDao().insert(SmsAccountEntity(it, tracked = true, firstSeenEpochMs = now)) }
            val accountTracked =
                sms.accountLast4 == null || db.smsAccountDao().all().firstOrNull { it.last4 == sms.accountLast4 }?.tracked != false
            val ruled = sms.counterparty?.let { db.smsRuleDao().find(normalise(it)) } != null

            var status: SmsStatus
            var match: SmsTransactionEntity? = null
            var scanSpendId: Long? = null
            when {
                sms.direction == null || sms.amountPaise == null || sms.kind == null -> status = SmsStatus.Unsorted
                !accountTracked || ruled -> status = SmsStatus.Ignored
                sms.kind == SmsKind.Failed || sms.kind == SmsKind.Reversal -> {
                    match = findDebit(sms, UNDO_WINDOW_MS, matchCounterparty = false)
                    status = if (match?.status == SmsStatus.Tracked.key) SmsStatus.Pending else SmsStatus.Cancelled
                }
                sms.kind == SmsKind.Refund -> {
                    match = findDebit(sms, REFUND_WINDOW_MS, matchCounterparty = true)
                    status = if (match == null || match.status == SmsStatus.Tracked.key) SmsStatus.Pending else SmsStatus.Cancelled
                }
                sms.direction == SmsDirection.Debit && sms.kind == SmsKind.Normal -> {
                    // A Scan & Pay payment the user said they made: this SMS
                    // confirms it, and its spend is already there (FR-70).
                    scanSpendId = db.scanWaitingFor(sms.amountPaise!!, sms.sentAtEpochMs)?.spendId
                    status = if (scanSpendId != null) SmsStatus.Tracked else SmsStatus.Pending
                }
                else -> status = SmsStatus.Pending
            }
            val row =
                SmsTransactionEntity(
                    smsHash = sms.smsHash,
                    direction = sms.direction?.key,
                    kind = sms.kind?.key,
                    amountPaise = sms.amountPaise,
                    counterparty = sms.counterparty,
                    accountLast4 = sms.accountLast4,
                    sentAtEpochMs = sms.sentAtEpochMs,
                    status = status.key,
                    spendId = match?.spendId ?: scanSpendId,
                    matchedId = match?.id,
                    createdAtEpochMs = now,
                    decidedAtEpochMs = if (scanSpendId != null) now else null,
                )
            val id = txns.insert(row)
            if (id == -1L) return@withTransaction CaptureOutcome.Duplicate
            if (scanSpendId != null) {
                db.scanPaymentDao().bySpend(scanSpendId)?.let {
                    db.scanPaymentDao().update(it.copy(status = ScanStatus.Matched.key, smsId = id, decidedAtEpochMs = now))
                }
            }
            // A debit that never became a spend is simply cancelled with it.
            if (match != null && status == SmsStatus.Cancelled) {
                txns.update(match.copy(status = SmsStatus.Cancelled.key, decidedAtEpochMs = now))
            }
            CaptureOutcome.Recorded(load(db, txns.get(id)!!))
        }
    }

    private suspend fun findDebit(
        sms: CapturedSms,
        windowMs: Long,
        matchCounterparty: Boolean,
    ): SmsTransactionEntity? =
        database().smsTransactionDao().findDebit(
            amountPaise = sms.amountPaise!!,
            accountLast4 = sms.accountLast4,
            counterparty = if (matchCounterparty) sms.counterparty else null,
            statuses = listOf(SmsStatus.Pending.key, SmsStatus.Later.key, SmsStatus.Tracked.key),
            fromEpochMs = sms.sentAtEpochMs - windowMs,
            toEpochMs = sms.sentAtEpochMs + CLOCK_SKEW_MS,
        )

    override suspend fun waiting(): List<SmsTxn> {
        val db = database()
        return db.smsTransactionDao().withStatus(listOf(SmsStatus.Pending.key, SmsStatus.Later.key), LIST_LIMIT).map { load(db, it) }
    }

    override suspend fun answered(): List<SmsTxn> {
        val db = database()
        val statuses = listOf(SmsStatus.Tracked, SmsStatus.Ignored, SmsStatus.Income, SmsStatus.NotInPlan, SmsStatus.Done)
        return db.smsTransactionDao().withStatus(statuses.map { it.key }, LIST_LIMIT).map { load(db, it) }
    }

    override suspend fun pendingCount(): Int = database().smsTransactionDao().count(listOf(SmsStatus.Pending.key))

    override suspend fun unsortedCount(): Int = database().smsTransactionDao().count(listOf(SmsStatus.Unsorted.key))

    override suspend fun track(
        id: Long,
        bucketName: String,
        bucketKind: BucketKind,
        category: String?,
    ): Long {
        val db = database()
        return db.withTransaction {
            val row = waitingRow(db, id)
            if (row.direction != SmsDirection.Debit.key || row.kind != SmsKind.Normal.key) throw SmsAnswerRejected("only a debit can be tracked")
            val spend =
                Spend(
                    amountPaise = row.amountPaise!!,
                    bucketName = bucketName,
                    bucketKind = bucketKind,
                    category = category,
                    spentOn = Instant.ofEpochMilli(row.sentAtEpochMs).atZone(clock.zone).toLocalDate(),
                    source = SpendSource.Sms,
                )
            if (spend.validate().isNotEmpty()) throw SmsAnswerRejected("the spend is not valid")
            val spendId =
                db.spendDao().insert(
                    SpendEntity(
                        amountPaise = spend.amountPaise,
                        bucketName = spend.bucketName.trim(),
                        bucketKind = spend.bucketKind.key,
                        category = spend.category?.trim()?.ifEmpty { null },
                        note = null,
                        spentOnEpochDay = spend.spentOn.toEpochDay(),
                        source = spend.source.key,
                        createdAtEpochMs = clock.millis(),
                    ),
                )
            db.smsTransactionDao().update(row.copy(status = SmsStatus.Tracked.key, spendId = spendId, decidedAtEpochMs = clock.millis()))
            spendId
        }
    }

    override suspend fun dontTrack(
        id: Long,
        always: Boolean,
    ) = answer(id, SmsStatus.Ignored, always)

    override suspend fun markIncome(
        id: Long,
        incomeSourceId: Long,
    ) {
        val db = database()
        db.withTransaction {
            val row = waitingRow(db, id)
            if (row.direction != SmsDirection.Credit.key) throw SmsAnswerRejected("only a credit is income")
            db.smsTransactionDao().update(
                row.copy(status = SmsStatus.Income.key, incomeSourceId = incomeSourceId, decidedAtEpochMs = clock.millis()),
            )
        }
    }

    override suspend fun notInPlan(
        id: Long,
        always: Boolean,
    ) = answer(id, SmsStatus.NotInPlan, always)

    override suspend fun later(id: Long) = answer(id, SmsStatus.Later, always = false)

    override suspend fun applyMatch(id: Long) {
        val db = database()
        db.withTransaction {
            val row = waitingRow(db, id)
            val matched = row.matchedId?.let { db.smsTransactionDao().get(it) } ?: throw SmsAnswerRejected("nothing to undo")
            val now = clock.millis()
            matched.spendId?.let {
                db.spendDao().delete(it)
                db.scanSpendRemoved(it, now)
            }
            db.smsTransactionDao().update(matched.copy(status = SmsStatus.Cancelled.key, decidedAtEpochMs = now))
            db.smsTransactionDao().update(row.copy(status = SmsStatus.Done.key, decidedAtEpochMs = now))
        }
    }

    override suspend fun undo(id: Long) {
        val db = database()
        db.withTransaction {
            val dao = db.smsTransactionDao()
            val row = dao.get(id) ?: throw SmsAnswerRejected("no such item")
            val status = SmsStatus.fromKey(row.status)
            if (status !in UNDOABLE) throw SmsAnswerRejected("this item cannot be undone")
            // An SMS matched to a Scan & Pay payment: the spend is the user's
            // "I paid", so it stays and waits for another SMS; only the match is undone.
            val scanned = db.scanPaymentDao().bySms(row.id) != null
            if (scanned) {
                db.scanSmsUnmatched(row.id)
            } else if (status == SmsStatus.Tracked) {
                row.spendId?.let { db.spendDao().delete(it) }
            }
            dao.update(
                row.copy(
                    status = SmsStatus.Pending.key,
                    spendId = if (status == SmsStatus.Tracked) null else row.spendId,
                    incomeSourceId = null,
                    decidedAtEpochMs = null,
                ),
            )
        }
    }

    override suspend fun spendDeleted(spendId: Long) {
        val db = database()
        db.withTransaction {
            val dao = db.smsTransactionDao()
            dao.trackedBySpend(spendId)?.let { dao.update(it.copy(status = SmsStatus.Ignored.key, spendId = null, decidedAtEpochMs = clock.millis())) }
            db.scanSpendRemoved(spendId, clock.millis())
        }
    }

    override suspend fun accounts(): List<SmsAccount> = database().smsAccountDao().all().map { SmsAccount(it.last4, it.tracked) }

    override suspend fun setAccountTracked(
        last4: String,
        tracked: Boolean,
    ) = database().smsAccountDao().setTracked(last4, tracked)

    override suspend fun rules(): List<SmsRule> = database().smsRuleDao().all().map { SmsRule(it.id, it.counterparty) }

    override suspend fun deleteRule(id: Long) = database().smsRuleDao().delete(id)

    private suspend fun answer(
        id: Long,
        status: SmsStatus,
        always: Boolean,
    ) {
        val db = database()
        db.withTransaction {
            val row = waitingRow(db, id)
            val now = clock.millis()
            if (always) {
                val who = row.counterparty ?: throw SmsAnswerRejected("no counterparty to remember")
                db.smsRuleDao().insert(SmsRuleEntity(counterparty = normalise(who), action = RULE_IGNORE, createdAtEpochMs = now))
            }
            db.smsTransactionDao().update(row.copy(status = status.key, decidedAtEpochMs = now))
        }
    }

    private suspend fun waitingRow(
        db: PayPlanDatabase,
        id: Long,
    ): SmsTransactionEntity {
        val row = db.smsTransactionDao().get(id) ?: throw SmsAnswerRejected("no such item")
        if (row.status != SmsStatus.Pending.key && row.status != SmsStatus.Later.key) throw SmsAnswerRejected("already answered")
        return row
    }

    private suspend fun load(
        db: PayPlanDatabase,
        row: SmsTransactionEntity,
    ): SmsTxn {
        val spend =
            row.spendId?.let { id ->
                db.spendDao().get(id)?.let {
                    Spend(
                        id = it.id,
                        amountPaise = it.amountPaise,
                        bucketName = it.bucketName,
                        bucketKind = BucketKind.fromKey(it.bucketKind) ?: BucketKind.Spend,
                        category = it.category,
                        note = it.note,
                        spentOn = LocalDate.ofEpochDay(it.spentOnEpochDay),
                        source = SpendSource.fromKey(it.source) ?: SpendSource.Manual,
                        paymentMethod = it.paymentMethod?.let(PaymentMethod::fromKey),
                    )
                }
            }
        return SmsTxn(
            id = row.id,
            direction = SmsDirection.fromKey(row.direction),
            kind = SmsKind.fromKey(row.kind),
            amountPaise = row.amountPaise,
            counterparty = row.counterparty,
            accountLast4 = row.accountLast4,
            sentAtEpochMs = row.sentAtEpochMs,
            status = SmsStatus.fromKey(row.status),
            spendId = row.spendId,
            spend = spend,
            incomeSourceId = row.incomeSourceId,
        )
    }

    companion object {
        const val RULE_IGNORE = "ignore"
        const val LIST_LIMIT = 200

        /** A failed or reversed payment refers to a debit from the last 7 days. */
        const val UNDO_WINDOW_MS = 7L * 24 * 60 * 60 * 1000

        /** A refund refers to a debit from the last 60 days. */
        const val REFUND_WINDOW_MS = 60L * 24 * 60 * 60 * 1000

        /** Bank SMS clocks can run a little ahead. */
        const val CLOCK_SKEW_MS = 60L * 60 * 1000

        private val UNDOABLE = setOf(SmsStatus.Tracked, SmsStatus.Ignored, SmsStatus.Income, SmsStatus.NotInPlan, SmsStatus.Later)

        fun normalise(counterparty: String): String = counterparty.trim().lowercase()
    }
}
