package app.payplan.mobile.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import app.payplan.core.data.db.DatabaseHolder
import app.payplan.core.data.db.isStorageFailure
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsAnswerRejected
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import java.time.Clock

/** "Don't track" tapped on a notification (FR-31). Not exported: only our own notifications reach it. */
class SmsActionReceiver : BroadcastReceiver() {
    override fun onReceive(
        context: Context,
        intent: Intent,
    ) {
        if (intent.action != ACTION_DONT_TRACK) return
        val id = intent.getLongExtra(EXTRA_ID, -1)
        if (id < 0) return
        val app = context.applicationContext
        val pending = goAsync()
        scope.launch {
            try {
                val holder = DatabaseHolder(app)
                holder.get()
                LocalSmsInbox({ holder.get() }, Clock.systemDefaultZone()).dontTrack(id, always = false)
            } catch (e: DatabaseKeyUnavailable) {
                // The data can't be opened; the item stays waiting in the app.
            } catch (e: SmsAnswerRejected) {
                // Already answered in the app.
            } catch (e: Exception) {
                // The item stays waiting in the app.
                if (!e.isStorageFailure()) throw e
            } finally {
                SmsNotifier(app).cancel(id)
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_DONT_TRACK = "app.payplan.mobile.sms.DONT_TRACK"
        const val EXTRA_ID = "id"
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
