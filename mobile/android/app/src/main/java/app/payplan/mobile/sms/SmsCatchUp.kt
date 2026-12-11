package app.payplan.mobile.sms

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.provider.Telephony
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsTxn
import app.payplan.sms.Sms
import java.time.Clock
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
        val (messages, newest) = read(since)
        val pending = SmsCapture(inbox).capture(messages)
        if (newest > since) inbox.markReadUpTo(newest)
        return pending
    }

    /** Inbox SMS received after [since], oldest first, and the newest receive time. */
    private fun read(since: Long): Pair<List<Sms>, Long> {
        val projection = arrayOf(Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE_SENT, Telephony.Sms.DATE)
        val out = mutableListOf<Sms>()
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
                while (out.size < MAX_PER_RUN && c.moveToNext()) {
                    val receivedAt = c.getLong(received)
                    // date_sent is the SMSC time stamp, the same one the receiver sees.
                    val sentAt = c.getLong(sent).takeIf { it > 0 } ?: receivedAt
                    out += Sms(c.getString(address).orEmpty(), c.getString(body).orEmpty(), sentAt)
                    newest = maxOf(newest, receivedAt)
                }
            }
        return out to newest
    }

    companion object {
        /** The first read goes back about one plan month (app-spec: current cycle only). */
        const val FIRST_READ_MS = 35L * 24 * 60 * 60 * 1000
        const val MAX_PER_RUN = 1000
    }
}
