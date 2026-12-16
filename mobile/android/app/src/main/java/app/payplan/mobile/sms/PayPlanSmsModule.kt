package app.payplan.mobile.sms

import android.app.NotificationManager
import app.payplan.mobile.specs.NativePayPlanSmsSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import kotlinx.coroutines.CancellationException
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

    private fun readInbox(promise: Promise, read: suspend SmsCatchUp.() -> Any) {
        scope.launch {
            try {
                promise.resolve(SmsCatchUp(context.applicationContext).read())
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (_: SecurityException) {
                promise.reject("permission", "SMS permission is required")
            } catch (_: Exception) {
                promise.reject("storage", "Could not read bank messages")
            }
        }
    }

    override fun catchUp(promise: Promise) = readInbox(promise) { run().size.toDouble() }

    override fun previewHistory(days: Double, promise: Promise) =
        readInbox(promise) { previewHistory(days.toInt()) }

    override fun confirmHistory(days: Double, hashes: String, promise: Promise) =
        readInbox(promise) { confirmHistory(days.toInt(), hashes).toDouble() }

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
