package app.payplan.mobile.sms

import android.content.Context
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.sms.CaptureOutcome
import app.payplan.core.data.sms.CapturedSms
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsDirection
import app.payplan.core.data.sms.SmsInbox
import app.payplan.core.data.sms.SmsInstrument
import app.payplan.core.data.sms.SmsKind
import app.payplan.core.data.sms.SmsStatus
import app.payplan.core.data.sms.SmsTxn
import app.payplan.mobile.updates.UpdateStore
import app.payplan.sms.Direction
import app.payplan.sms.Sms
import app.payplan.sms.SmsExtensions
import app.payplan.sms.SmsResult
import app.payplan.sms.TxnKind
import app.payplan.sms.SmsInstrument as ParserInstrument
import java.time.Clock

/**
 * Reads bank SMS into the SMS inbox (FR-27 to FR-31). The SMS text is parsed
 * here and then dropped: only the parser's fields reach the database, and
 * nothing is logged or sent anywhere (FR-29, NFR-11).
 */
class SmsCapture(
    private val inbox: SmsInbox,
    private val parser: SmsExtensions = SmsExtensions(),
) {
    /** Records each SMS and returns the new items that wait for the user. */
    suspend fun capture(messages: List<Sms>): List<SmsTxn> {
        if (!inbox.settings().enabled) return emptyList()
        val own = inbox.ownAccounts()
        return messages.mapNotNull { sms ->
            val captured = toCaptured(parser.parse(sms, own)) ?: return@mapNotNull null
            (inbox.capture(captured) as? CaptureOutcome.Recorded)?.txn?.takeIf { it.status == SmsStatus.Pending }
        }
    }

    companion object {
        /** Builds a capture over the app's one database; null when its key is lost (ADR-0005). */
        suspend fun open(context: Context): SmsCapture? =
            try {
                val holder = DatabaseHolder(context)
                holder.get()
                SmsCapture(LocalSmsInbox({ holder.get() }, Clock.systemDefaultZone()), UpdateStore(context).parser())
            } catch (e: DatabaseKeyUnavailable) {
                null
            }

        /** Skipped SMS (OTP, adverts, unknown senders, own transfers) are never stored (FR-28). */
        internal fun toCaptured(result: SmsResult): CapturedSms? =
            when (result) {
                is SmsResult.Skipped -> null
                is SmsResult.Unsorted ->
                    CapturedSms(result.smsHash, null, null, null, null, null, result.sentAtMillis)
                is SmsResult.Transaction ->
                    CapturedSms(
                        smsHash = result.smsHash,
                        direction = if (result.direction == Direction.Debit) SmsDirection.Debit else SmsDirection.Credit,
                        kind =
                            when (result.kind) {
                                TxnKind.Normal -> SmsKind.Normal
                                TxnKind.Refund -> SmsKind.Refund
                                TxnKind.Reversal -> SmsKind.Reversal
                                TxnKind.Failed -> SmsKind.Failed
                            },
                        amountPaise = result.amountPaise,
                        counterparty = result.counterparty,
                        accountLast4 = result.accountLast4,
                        sentAtEpochMs = result.sentAtMillis,
                        instrument =
                            when (result.instrument) {
                                ParserInstrument.Bank -> SmsInstrument.Bank
                                ParserInstrument.Atm -> SmsInstrument.Atm
                                ParserInstrument.CreditCard -> SmsInstrument.CreditCard
                            },
                    )
            }
    }
}
