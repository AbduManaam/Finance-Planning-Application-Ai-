package app.payplan.mobile.sms

import android.app.NotificationManager
import app.payplan.core.data.db.isStorageFailure
import app.payplan.mobile.specs.NativePayPlanSmsSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** TurboModule for bank SMS tracking (FR-27, FR-78). Off the main and JS threads. */
class PayPlanSmsModule(
    private val context: ReactApplicationContext,
) : NativePayPlanSmsSpec(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun catchUp(promise: Promise) {
        scope.launch {
            try {
                // The app is open: the list shows new items, so no notification.
                promise.resolve(SmsCatchUp(context.applicationContext).run().size.toDouble())
            } catch (e: Exception) {
                if (!e.isStorageFailure()) throw e
                promise.reject("storage", "storage failure")
            }
        }
    }

    override fun clearNotifications() {
        val manager = context.getSystemService(NotificationManager::class.java)
        manager.activeNotifications
            .filter { it.notification.channelId == SmsNotifier.CHANNEL_ID }
            .forEach { manager.cancel(it.tag, it.id) }
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }
}
