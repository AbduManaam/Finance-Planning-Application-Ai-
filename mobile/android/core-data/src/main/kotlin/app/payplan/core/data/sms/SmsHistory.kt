package app.payplan.core.data.sms

import androidx.room.withTransaction
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.SmsAccountEntity
import app.payplan.core.data.db.SmsTransactionEntity
import app.payplan.core.data.scanpay.scanWaitingFor
import java.time.Clock

data class HistoryPreview(val items: List<CapturedSms>, val duplicates: Int)

/** Only normal debits, ATM withdrawals and credits can be queued for manual review.
 * Do not apply a historical adjustment to a live spend, or offer its cancelled debit.
 */
internal fun historyBatch(rows: List<CapturedSms>): HistoryPreview {
    val unique = rows.distinctBy { it.smsHash }
    return HistoryPreview(historyCandidates(unique), rows.size - unique.size)
}

internal fun historyCandidates(rows: List<CapturedSms>): List<CapturedSms> {
    val candidates = mutableListOf<CapturedSms>()
    for (row in rows.sortedBy { it.sentAtEpochMs }) {
        if (row.direction == null || row.amountPaise == null || row.amountPaise <= 0 || row.kind == null) continue
        if (row.kind == SmsKind.Normal) {
            candidates.add(row)
            continue
        }
        val refund = row.kind == SmsKind.Refund
        val window = if (refund) LocalSmsInbox.REFUND_WINDOW_MS else LocalSmsInbox.UNDO_WINDOW_MS
        val index = candidates.indexOfLast {
            it.direction == SmsDirection.Debit && it.amountPaise == row.amountPaise &&
                row.sentAtEpochMs - it.sentAtEpochMs in 0..window &&
                (row.accountLast4 == null || it.accountLast4 == null || row.accountLast4 == it.accountLast4) &&
                (!refund || row.counterparty == null || it.counterparty == null || row.counterparty.equals(it.counterparty, true))
        }
        if (index >= 0) candidates.removeAt(index)
    }
    return candidates.asReversed()
}

/** Manual history never advances catch-up, posts to the wallet, or changes existing rows. */
class SmsHistory(private val db: PayPlanDatabase, private val clock: Clock) {
    suspend fun preview(rows: List<CapturedSms>): HistoryPreview = db.withTransaction { filter(rows) }

    private suspend fun filter(rows: List<CapturedSms>): HistoryPreview {
        check(db.smsSettingsDao().get()?.enabled == true)
        val excluded = db.smsAccountDao().all().filterNot { it.tracked }.map { it.last4 }.toSet()
        val ignored = db.smsRuleDao().all().map { it.counterparty }.toSet()
        val (candidates, repeated) = historyBatch(rows)
        val existing = candidates.map { it.smsHash }.chunked(500).flatMap { db.smsTransactionDao().existingHashes(it) }.toSet()
        var duplicates = repeated
        val items = candidates.filter { row ->
            when {
                row.smsHash in existing -> {
                    duplicates++
                    false
                }
                row.accountLast4 in excluded || row.counterparty?.let { LocalSmsInbox.normalise(it) } in ignored -> false
                alreadyEntered(row) -> {
                    duplicates++
                    false
                }
                else -> true
            }
        }
        return HistoryPreview(items, duplicates)
    }

    private suspend fun alreadyEntered(row: CapturedSms): Boolean {
        if (row.direction != SmsDirection.Debit || row.instrument == SmsInstrument.Atm) return false
        val amount = requireNotNull(row.amountPaise)
        val time = row.sentAtEpochMs
        return db.scanWaitingFor(amount, time)?.spendId != null ||
            db.spendDao().findMergeCandidate(
                amount,
                time - LocalSmsInbox.MERGE_WINDOW_MS,
                time + LocalSmsInbox.MERGE_WINDOW_MS,
                time,
            ) != null
    }

    /** Recheck filters and hashes inside the write transaction, including races with live SMS. */
    suspend fun confirm(rows: List<CapturedSms>, selected: Set<String>): Int = db.withTransaction {
        require(selected.isNotEmpty())
        val now = clock.millis()
        var added = 0
        for (row in filter(rows).items) {
            if (row.smsHash !in selected) continue
            val id = db.smsTransactionDao().insert(
                SmsTransactionEntity(
                    smsHash = row.smsHash,
                    direction = row.direction?.key,
                    kind = row.kind?.key,
                    amountPaise = row.amountPaise,
                    counterparty = row.counterparty,
                    accountLast4 = row.accountLast4,
                    sentAtEpochMs = row.sentAtEpochMs,
                    status = SmsStatus.Pending.key,
                    createdAtEpochMs = now,
                    instrument = row.instrument.key,
                ),
            )
            if (id == -1L) continue
            row.accountLast4?.let { db.smsAccountDao().insert(SmsAccountEntity(it, tracked = true, firstSeenEpochMs = now)) }
            added++
        }
        added
    }
}
