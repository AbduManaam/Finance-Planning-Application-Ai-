package app.payplan.mobile.alerts

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.net.toUri
import app.payplan.mobile.MainActivity
import app.payplan.mobile.R

/**
 * Shows money alerts (FR-42, FR-43, FR-84) on the phone only (FR-85).
 * Tapping one opens PayPlan on Home. Amounts stay off the lock screen.
 */
class AlertNotifier(
    private val context: Context,
) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    fun allowed(): Boolean =
        manager.areNotificationsEnabled() &&
            (
                Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                    context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            )

    fun show(alert: ScheduledAlert) {
        if (!allowed()) return
        ensureChannel()
        manager.notify(TAG, Alerts.requestCode(alert.id), build(alert))
    }

    private fun build(alert: ScheduledAlert): Notification {
        val target =
            if (alert.kind == Alerts.KIND_SMS_UNSORTED) {
                Intent(Intent.ACTION_VIEW, "payplan://sms".toUri())
                    .setPackage(context.packageName)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            } else {
                Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
        val open =
            PendingIntent.getActivity(
                context,
                Alerts.requestCode(alert.id),
                target,
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        return Notification
            .Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(alert.title)
            .setContentText(alert.body)
            .setStyle(Notification.BigTextStyle().bigText(alert.body))
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(
                Notification
                    .Builder(context, CHANNEL_ID)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(context.getString(R.string.alerts_public_title))
                    .build(),
            ).build()
    }

    private fun ensureChannel() {
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, context.getString(R.string.alerts_channel_name), NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = context.getString(R.string.alerts_channel_description)
            },
        )
    }

    companion object {
        const val CHANNEL_ID = "money_alerts"
        private const val TAG = "alert"
    }
}
