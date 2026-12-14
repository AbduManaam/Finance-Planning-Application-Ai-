package app.payplan.mobile.alerts

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsDirection
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Clock

/**
 * An alert's time came (FR-42, FR-43, FR-84), or the phone restarted or the
 * app was updated, which clears every alarm: the saved schedule is set again
 * and alerts missed in the last few hours are shown. Not exported: only our
 * own alarms and the system's boot broadcasts reach it.
 */
class AlertReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        val app = context.applicationContext
        when (intent.action) {
            ACTION_FIRE -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return
                val pending = goAsync()
                scope.launch {
                    try {
                        fire(app, id)
                    } finally {
                        pending.finish()
                    }
                }
            }
            Intent.ACTION_BOOT_COMPLETED, Intent.ACTION_MY_PACKAGE_REPLACED -> {
                val pending = goAsync()
                scope.launch {
                    try {
                        rearm(app)
                    } finally {
                        pending.finish()
                    }
                }
            }
        }
    }

    private suspend fun fire(
        app: Context,
        id: String,
    ) {
        val store = AlertStore(app)
        val alert = store.schedule().firstOrNull { it.id == id } ?: return
        store.remove(id)
        if (!Alerts.skip(alert, creditTimes(app, alert)) && !Alerts.skipUnsorted(alert, waitingSmsCount(app, alert))) {
            AlertNotifier(app).show(alert)
        }
    }

    private suspend fun rearm(app: Context) {
        val store = AlertStore(app)
        val plan = Alerts.rearm(store.schedule(), System.currentTimeMillis())
        store.saveSchedule(plan.arm)
        val scheduler = AlertScheduler(app)
        plan.arm.forEach { scheduler.arm(it) }
        val notifier = AlertNotifier(app)
        plan.showNow.forEach { alert ->
            if (!Alerts.skip(alert, creditTimes(app, alert)) && !Alerts.skipUnsorted(alert, waitingSmsCount(app, alert))) {
                notifier.show(alert)
            }
        }
    }

    /** Count of waiting + unsorted bank SMS when an [Alerts.KIND_SMS_UNSORTED] reminder fires (FR-33). */
    private suspend fun waitingSmsCount(
        app: Context,
        alert: ScheduledAlert,
    ): Int {
        if (alert.kind != Alerts.KIND_SMS_UNSORTED) return 1
        return try {
            val holder = DatabaseHolder(app)
            holder.get()
            val inbox = LocalSmsInbox({ holder.get() }, Clock.systemDefaultZone())
            if (!inbox.settings().enabled) return 0
            inbox.waiting().size + inbox.unsortedCount()
        } catch (e: Exception) {
            0
        }
    }

    /** Times of bank SMS credits, read only for a salary reminder. Empty if SMS is off or unreadable. */
    private suspend fun creditTimes(
        app: Context,
        alert: ScheduledAlert,
    ): List<Long> {
        if (alert.creditSinceMs == null) return emptyList()
        return try {
            val holder = DatabaseHolder(app)
            holder.get()
            val inbox = LocalSmsInbox({ holder.get() }, Clock.systemDefaultZone())
            if (!inbox.settings().enabled) return emptyList()
            (inbox.waiting() + inbox.answered())
                .filter { it.direction == SmsDirection.Credit }
                .map { it.sentAtEpochMs }
        } catch (e: Exception) {
            // Can't tell: the reminder is the safer side.
            emptyList()
        }
    }

    companion object {
        const val ACTION_FIRE = "app.payplan.mobile.alerts.FIRE"
        const val EXTRA_ID = "id"
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
