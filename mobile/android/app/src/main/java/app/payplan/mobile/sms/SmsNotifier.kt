package app.payplan.mobile.sms

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.os.Build
import androidx.core.net.toUri
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.profile.LocalProfileRepository
import app.payplan.core.data.sms.SmsDirection
import app.payplan.core.data.sms.SmsKind
import app.payplan.core.data.sms.SmsTxn
import app.payplan.mobile.R
import kotlinx.coroutines.flow.first
import java.util.Locale

/**
 * "₹450 at ZUDIO: which bucket?" (UC-2, FR-27) and "₹45,000 received: what is
 * it?" (FR-30, FR-83), on the phone only: no server push (FR-85). Tapping
 * opens the review list; a debit also offers "Don't track". Text follows the
 * app's language, not the phone's.
 */
class SmsNotifier(
    private val context: Context,
) {
    private val manager = context.getSystemService(NotificationManager::class.java)

    suspend fun notifyEach(items: List<SmsTxn>) {
        if (items.isEmpty() || !allowed()) return
        val text = localized()
        ensureChannel(text)
        items.forEach { manager.notify(TAG, it.id.toInt(), build(text, it)) }
    }

    /** After a catch-up: one line per item, or one summary when there are many. */
    suspend fun notifyCaughtUp(items: List<SmsTxn>) {
        if (items.size <= MAX_SINGLE) return notifyEach(items)
        if (!allowed()) return
        val text = localized()
        ensureChannel(text)
        manager.notify(
            TAG,
            SUMMARY_ID,
            base(text)
                .setContentTitle(text.getString(R.string.sms_summary_title, items.size))
                .setContentText(text.getString(R.string.sms_summary_text))
                .build(),
        )
    }

    fun cancel(id: Long) = manager.cancel(TAG, id.toInt())

    private fun allowed(): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    private fun build(
        text: Context,
        item: SmsTxn,
    ): Notification {
        val amount = RupeeText.of(item.amountPaise ?: 0)
        val who = item.counterparty
        val (title, body) =
            when {
                item.kind == SmsKind.Refund ->
                    text.getString(R.string.sms_refund_title, amount) to text.getString(R.string.sms_refund_text)
                item.kind == SmsKind.Reversal || item.kind == SmsKind.Failed ->
                    text.getString(R.string.sms_reversal_title, amount) to text.getString(R.string.sms_reversal_text)
                item.direction == SmsDirection.Credit ->
                    (
                        if (who != null) {
                            text.getString(R.string.sms_credit_title_from, amount, who)
                        } else {
                            text.getString(R.string.sms_credit_title, amount)
                        }
                    ) to text.getString(R.string.sms_credit_text)
                else ->
                    (
                        if (who != null) {
                            text.getString(R.string.sms_debit_title_at, amount, who)
                        } else {
                            text.getString(R.string.sms_debit_title, amount)
                        }
                    ) to text.getString(R.string.sms_debit_text)
            }
        val builder = base(text).setContentTitle(title).setContentText(body)
        if (item.direction == SmsDirection.Debit && item.kind == SmsKind.Normal) {
            val dontTrack =
                PendingIntent.getBroadcast(
                    context,
                    item.id.toInt(),
                    Intent(context, SmsActionReceiver::class.java)
                        .setAction(SmsActionReceiver.ACTION_DONT_TRACK)
                        .putExtra(SmsActionReceiver.EXTRA_ID, item.id),
                    PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
                )
            builder.addAction(Notification.Action.Builder(null, text.getString(R.string.sms_action_dont_track), dontTrack).build())
        }
        return builder.build()
    }

    private fun base(text: Context): Notification.Builder {
        val open =
            PendingIntent.getActivity(
                context,
                0,
                Intent(Intent.ACTION_VIEW, REVIEW_URL.toUri()).setPackage(context.packageName),
                PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
            )
        return Notification
            .Builder(context, CHANNEL_ID)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentIntent(open)
            .setAutoCancel(true)
            .setCategory(Notification.CATEGORY_REMINDER)
            // Amounts and names stay off the lock screen.
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setPublicVersion(
                Notification
                    .Builder(context, CHANNEL_ID)
                    .setSmallIcon(R.mipmap.ic_launcher)
                    .setContentTitle(text.getString(R.string.sms_public_title))
                    .build(),
            )
    }

    private fun ensureChannel(text: Context) {
        manager.createNotificationChannel(
            NotificationChannel(CHANNEL_ID, text.getString(R.string.sms_channel_name), NotificationManager.IMPORTANCE_DEFAULT).apply {
                description = text.getString(R.string.sms_channel_description)
            },
        )
    }

    /** Resources in the app's language (profile), falling back to English. */
    private suspend fun localized(): Context {
        val tag =
            try {
                val holder = DatabaseHolder(context)
                LocalProfileRepository({ holder.get() }).observe().first()?.language?.tag
            } catch (e: Exception) {
                // The words of a notification are not worth failing it for.
                null
            } ?: "en"
        val config = Configuration(context.resources.configuration).apply { setLocale(Locale.forLanguageTag(tag)) }
        return context.createConfigurationContext(config)
    }

    companion object {
        const val CHANNEL_ID = "sms_spends"
        const val REVIEW_URL = "payplan://sms"
        private const val TAG = "sms"
        private const val SUMMARY_ID = -1
        private const val MAX_SINGLE = 3
    }
}
