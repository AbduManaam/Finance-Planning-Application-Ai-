package app.payplan.mobile.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import app.payplan.core.data.db.isStorageFailure
import app.payplan.sms.Sms
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * A new SMS (FR-27). Runs only after the first unlock: the app is not
 * direct-boot aware, so nothing is stored before it (FR-78, NFR-8); SMS that
 * arrive earlier are read by [SmsCatchUp]. A long SMS comes in parts, which
 * are joined before parsing, the same way the inbox stores them.
 */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent)?.filterNotNull().orEmpty()
        if (parts.isEmpty()) return
        val messages =
            parts
                .groupBy { it.originatingAddress.orEmpty() }
                .map { (sender, pieces) ->
                    Sms(sender, pieces.joinToString("") { it.messageBody.orEmpty() }, pieces.first().timestampMillis)
                }
        val app = context.applicationContext
        val pending = goAsync()
        scope.launch {
            try {
                val capture = SmsCapture.open(app) ?: return@launch
                SmsNotifier(app).notifyEach(capture.capture(messages))
            } catch (e: Exception) {
                // A full disk or a busy database must not crash the phone's
                // SMS delivery; the catch-up reads this SMS again later.
                if (!e.isStorageFailure()) throw e
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
