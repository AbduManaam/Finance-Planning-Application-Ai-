package app.payplan.mobile.updates

import app.payplan.mobile.specs.NativePayPlanUpdatesSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

class PayPlanUpdatesModule(context: ReactApplicationContext) : NativePayPlanUpdatesSpec(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val store = UpdateStore(context.applicationContext)

    override fun snapshot(language: String, refresh: Boolean, promise: Promise) =
        perform(promise) { store.snapshot(language, refresh) }

    override fun dismiss(key: String, promise: Promise) =
        perform(promise) {
            store.dismiss(key)
            null
        }

    private fun perform(promise: Promise, work: () -> String?) {
        scope.launch {
            try {
                promise.resolve(work())
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                promise.reject("updates", "Updates unavailable")
            }
        }
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }
}
