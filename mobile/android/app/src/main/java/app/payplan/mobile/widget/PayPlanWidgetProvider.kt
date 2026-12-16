package app.payplan.mobile.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import app.payplan.core.data.security.KeystoreKeyWrapper
import app.payplan.core.data.security.WrappedKey
import app.payplan.mobile.MainActivity
import app.payplan.mobile.R
import app.payplan.mobile.clearAndCheckCommit
import org.json.JSONObject
import java.io.File
import java.time.LocalDate

/**
 * Android home screen widget showing today's Safe-to-Spend amount and days
 * left in the cycle (M5, docs/srs.md §4.5). Stores pre-formatted display labels
 * only so opening the widget never reads the encrypted database directly.
 */
class PayPlanWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        val snapshot = WidgetPrefs.read(context)
        appWidgetIds.forEach { id ->
            appWidgetManager.updateAppWidget(id, buildViews(context, snapshot))
        }
    }

    companion object {
        fun refreshAll(context: Context) {
            val appContext = context.applicationContext
            val manager = AppWidgetManager.getInstance(appContext)
            val ids = manager.getAppWidgetIds(ComponentName(appContext, PayPlanWidgetProvider::class.java))
            if (ids.isEmpty()) return
            val snapshot = WidgetPrefs.read(appContext)
            ids.forEach { id -> manager.updateAppWidget(id, buildViews(appContext, snapshot)) }
        }

        private fun buildViews(
            context: Context,
            snapshot: WidgetSnapshot,
        ): RemoteViews {
            val launch =
                PendingIntent.getActivity(
                    context,
                    0,
                    Intent(context, MainActivity::class.java).apply {
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    },
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                )
            return RemoteViews(context.packageName, R.layout.payplan_widget).apply {
                setTextViewText(R.id.widget_title, snapshot.title)
                setTextViewText(R.id.widget_amount, snapshot.amountText)
                setTextViewText(R.id.widget_subtitle, snapshot.subtitle)
                setOnClickPendingIntent(R.id.widget_root, launch)
            }
        }
    }
}

internal data class WidgetSnapshot(
    val title: String,
    val amountText: String,
    val subtitle: String,
)

internal object WidgetPrefs {
    private const val ALIAS = "payplan_widget_kek"
    private fun fallback(context: Context) =
        WidgetSnapshot(context.getString(R.string.app_name), "—", context.getString(R.string.widget_open_plan))

    private fun file(context: Context) = File(context.noBackupFilesDir, "widget.bin")

    @Synchronized
    fun save(context: Context, title: String, amountText: String, subtitle: String) {
        val plain =
            JSONObject()
                .put("day", LocalDate.now().toString())
                .put("title", title)
                .put("amount", amountText)
                .put("subtitle", subtitle)
        file(context).writeBytes(KeystoreKeyWrapper(ALIAS).wrap(plain.toString().toByteArray()).encode())
    }

    @Synchronized
    fun read(context: Context): WidgetSnapshot =
        try {
            val data = WrappedKey.decode(file(context).readBytes())
            val json = JSONObject(String(KeystoreKeyWrapper(ALIAS).unwrap(data), Charsets.UTF_8))
            if (json.getString("day") == LocalDate.now().toString()) {
                WidgetSnapshot(json.getString("title"), json.getString("amount"), json.getString("subtitle"))
            } else {
                fallback(context)
            }
        } catch (_: Exception) {
            fallback(context)
        }

    @Synchronized
    fun clear(context: Context) {
        val snapshot = file(context)
        check(!snapshot.exists() || snapshot.delete())
    }

    @Synchronized
    fun erase(context: Context) {
        clear(context)
        KeystoreKeyWrapper.deleteAlias(ALIAS)
        context.getSharedPreferences("payplan_home_widget", Context.MODE_PRIVATE).clearAndCheckCommit()
    }
}
