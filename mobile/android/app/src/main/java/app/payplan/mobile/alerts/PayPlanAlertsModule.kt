package app.payplan.mobile.alerts

import android.content.Intent
import android.provider.Settings
import app.payplan.mobile.specs.NativePayPlanAlertsSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** TurboModule for money alerts (FR-42 to FR-44, FR-84, FR-85). Off the main and JS threads. */
class PayPlanAlertsModule(
    private val context: ReactApplicationContext,
) : NativePayPlanAlertsSpec(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val store by lazy { AlertStore(context.applicationContext) }

    override fun read(promise: Promise) {
        scope.launch { promise.resolve(store.readState()) }
    }

    override fun write(
        json: String,
        promise: Promise,
    ) {
        scope.launch {
            store.writeState(json)
            promise.resolve(null)
        }
    }

    override fun schedule(
        json: String,
        promise: Promise,
    ) {
        scope.launch {
            try {
                val next = Alerts.parse(json)
                val old = store.schedule()
                store.saveSchedule(next)
                AlertScheduler(context.applicationContext).replace(old, next)
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("alerts", "could not schedule alerts")
            }
        }
    }

    override fun show(
        json: String,
        promise: Promise,
    ) {
        scope.launch {
            try {
                val notifier = AlertNotifier(context.applicationContext)
                Alerts.parse(json).forEach { notifier.show(it) }
                promise.resolve(null)
            } catch (e: Exception) {
                promise.reject("alerts", "could not show alerts")
            }
        }
    }

    override fun allowed(): Boolean = AlertNotifier(context.applicationContext).allowed()

    override fun openSettings() {
        val intent =
            Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }
}
