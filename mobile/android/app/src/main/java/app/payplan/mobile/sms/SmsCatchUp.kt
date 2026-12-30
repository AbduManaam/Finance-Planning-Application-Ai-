package app.payplan.mobile.sms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.sms.CapturedSms
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsHistory
import app.payplan.core.data.sms.SmsTxn
import app.payplan.mobile.updates.UpdateStore
import app.payplan.sms.Sms
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import org.json.JSONArray
import org.json.JSONObject
import java.time.Clock
import java.time.Instant
import java.time.LocalDate

/**
 * Reads bank SMS from the inbox that the receiver missed: after a restart
 * (FR-78), while the app was updated, or from the start of the current plan
 * month when the user first turns tracking on. Duplicates are dropped by SMS hash.
 */
class SmsCatchUp(
    private val context: Context,
    private val clock: Clock = Clock.systemDefaultZone(),
) {
    /** The new items waiting for the user; empty when tracking is off or not allowed. */
    suspend fun run(): List<SmsTxn> {
        if (context.checkSelfPermission(Manifest.permission.READ_SMS) != PackageManager.PERMISSION_GRANTED) return emptyList()
        val holder = DatabaseHolder(context)
        val db =
            try {
                holder.get()
            } catch (e: DatabaseKeyUnavailable) {
                return emptyList()
            }
        val inbox = LocalSmsInbox({ holder.get() }, clock)
        val settings = inbox.settings()
        if (!settings.enabled) return emptyList()
        // An SMS from before the current plan month can't change it, so the
        // first read starts at that month (about a month back before the first).
        val monthStart =
            db.cycleDao().latest()?.let {
                LocalDate.ofEpochDay(it.startEpochDay).atStartOfDay(clock.zone).toInstant().toEpochMilli()
            }
        val since = maxOf(settings.readUpToEpochMs, monthStart ?: (clock.millis() - FIRST_READ_MS))
        val messages = mutableListOf<Sms>()
        val newest = read(since, MAX_PER_RUN) { messages.add(it) } ?: return emptyList()
        val pending = SmsCapture(inbox, UpdateStore(context).parser()).capture(messages)
        if (newest > since) inbox.markReadUpTo(newest)
        return pending
    }

    /** Read a fixed number of local calendar days, including today. No raw text leaves the cursor loop. */
    private suspend fun history(days: Int): Triple<SmsHistory, List<CapturedSms>, Int> {
        check(context.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED)
        val db = DatabaseHolder(context).get()
        val inbox = LocalSmsInbox({ db }, clock)
        check(inbox.settings().enabled)
        val accounts = inbox.ownAccounts()
        val parser = UpdateStore(context).parser()
        val rows = mutableListOf<CapturedSms>()
        val start = historyStart(days, clock)
        val now = clock.millis()
        val coroutine = currentCoroutineContext()
        var scanned = 0
        read(start - 1, Int.MAX_VALUE) { sms ->
            coroutine.ensureActive()
            scanned++
            if (sms.sentAtMillis in start..now) {
                SmsCapture.toCaptured(parser.parse(sms, accounts))?.let { rows.add(it) }
            }
        } ?: error("SMS inbox unavailable")
        check(context.checkSelfPermission(Manifest.permission.READ_SMS) == PackageManager.PERMISSION_GRANTED)
        return Triple(SmsHistory(db, clock), rows, scanned)
    }

    suspend fun previewHistory(days: Int): String {
        val (history, rows, scanned) = history(days)
        val preview = history.preview(rows)
        val items = JSONArray()
        for (row in preview.items) {
            items.put(
                JSONObject()
                    .put("id", row.smsHash)
                    .put("amountPaise", row.amountPaise)
                    .put("direction", row.direction?.key)
                    .put("atm", row.instrument.key == "atm")
                    .put("who", row.counterparty.orEmpty())
                    .put("account", row.accountLast4.orEmpty())
                    .put("date", Instant.ofEpochMilli(row.sentAtEpochMs).atZone(clock.zone).toLocalDate().toString()),
            )
        }
        return JSONObject()
            .put("scanned", scanned)
            .put("ignored", rows.size - preview.items.size - preview.duplicates)
            .put("other", scanned - rows.size)
            .put("duplicates", preview.duplicates)
            .put("items", items)
            .toString()
    }

    suspend fun confirmHistory(days: Int, hashes: String): Int {
        val ids = JSONArray(hashes)
        require(ids.length() in 1..LocalSmsInbox.LIST_LIMIT)
        val selected = (0 until ids.length()).map { ids.getString(it) }.toSet()
        // Re-read instead of accepting amounts, dates or recipients from JS or retaining private drafts.
        val (history, rows) = history(days)
        return history.confirm(rows, selected)
    }

    private fun read(since: Long, limit: Int, accept: (Sms) -> Unit): Long? {
        val projection = arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE_SENT, Telephony.Sms.DATE)
        var count = 0
        var newest = since
        context.contentResolver
            .query(
                Telephony.Sms.Inbox.CONTENT_URI,
                projection,
                "${Telephony.Sms.DATE} > ?",
                arrayOf(since.toString()),
                "${Telephony.Sms.DATE} ASC",
            )?.use { c ->
                val address = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS)
                val body = c.getColumnIndexOrThrow(Telephony.Sms.BODY)
                val sent = c.getColumnIndexOrThrow(Telephony.Sms.DATE_SENT)
                val received = c.getColumnIndexOrThrow(Telephony.Sms.DATE)
                // The rest is read next time: the mark only moves past what was read.
                while (count < limit && c.moveToNext()) {
                    val receivedAt = c.getLong(received)
                    // date_sent is the SMSC time stamp, the same one the receiver sees.
                    val sentAt = c.getLong(sent).takeIf { it > 0 } ?: receivedAt
                    accept(Sms(c.getString(address).orEmpty(), c.getString(body).orEmpty(), sentAt))
                    count++
                    newest = maxOf(newest, receivedAt)
                }
            } ?: return null
        return newest
    }

    companion object {
        fun historyStart(days: Int, clock: Clock): Long {
            require(days == 30 || days == 60 || days == 90)
            return LocalDate.now(clock).minusDays(days - 1L).atStartOfDay(clock.zone).toInstant().toEpochMilli()
        }

        /** The first read goes back about one plan month (app-spec: current cycle only). */
        const val FIRST_READ_MS = 35L * 24 * 60 * 60 * 1000
        const val MAX_PER_RUN = 1000
    }
}
