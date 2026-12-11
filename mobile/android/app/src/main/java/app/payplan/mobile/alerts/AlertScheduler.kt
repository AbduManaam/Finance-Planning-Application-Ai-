package app.payplan.mobile.alerts

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

/**
 * Sets one alarm per alert with the AlarmManager. Inexact alarms that may
 * run in Doze: an alert can come a few minutes late, but needs no special
 * permission and costs little battery (NFR-16).
 */
class AlertScheduler(
    private val context: Context,
) {
    private val alarms = context.getSystemService(AlarmManager::class.java)

    /** Replaces every alarm: the old schedule's are cancelled first. */
    fun replace(
        old: List<ScheduledAlert>,
        new: List<ScheduledAlert>,
    ) {
        old.forEach { alarms.cancel(intent(it.id)) }
        new.forEach { arm(it) }
    }

    fun arm(alert: ScheduledAlert) {
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, alert.fireAtMs, intent(alert.id))
    }

    private fun intent(id: String): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            Alerts.requestCode(id),
            Intent(context, AlertReceiver::class.java)
                .setAction(AlertReceiver.ACTION_FIRE)
                .putExtra(AlertReceiver.EXTRA_ID, id),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
}
