package app.payplan.mobile.widget

import app.payplan.mobile.specs.NativePayPlanWidgetSpec
import com.facebook.react.bridge.ReactApplicationContext

/** Updates or clears the Android Home screen Safe-to-Spend widget (M5). */
class PayPlanWidgetModule(
    private val context: ReactApplicationContext,
) : NativePayPlanWidgetSpec(context) {
    override fun update(
        title: String,
        amountText: String,
        subtitle: String,
    ) {
        try {
            WidgetPrefs.save(context, title, amountText, subtitle)
            PayPlanWidgetProvider.refreshAll(context)
        } catch (_: Exception) {
            clear()
        }
    }

    override fun clear() {
        runCatching { WidgetPrefs.clear(context) }
            .onFailure { runCatching { WidgetPrefs.erase(context) } }
        runCatching { PayPlanWidgetProvider.refreshAll(context) }
    }
}
