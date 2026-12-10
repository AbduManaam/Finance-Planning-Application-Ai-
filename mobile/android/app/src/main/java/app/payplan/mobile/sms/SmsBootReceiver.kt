package app.payplan.mobile.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.payplan.core.data.db.isStorageFailure
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * After a restart (delivered after the first unlock, since the app is not
 * direct-boot aware) or an app update, reads the SMS the receiver could not
 * see (FR-78).
 */
class SmsBootReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val app = context.applicationContext
        val pending = goAsync()
        scope.launch {
            try {
                SmsNotifier(app).notifyCaughtUp(SmsCatchUp(app).run())
            } catch (e: Exception) {
                // Read again the next time the app opens.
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
