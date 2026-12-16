package app.payplan.mobile.alerts

import android.content.Context
import androidx.core.content.edit
import app.payplan.core.data.security.KeyWrapper
import app.payplan.core.data.security.KeystoreKeyWrapper
import app.payplan.core.data.security.WrappedKey
import app.payplan.mobile.clearAndCheckCommit
import java.io.File

/**
 * Where alerts live on the phone. The schedule holds amounts, so it is
 * encrypted with its own Android Keystore key (AES-GCM, ADR-0005) and kept in
 * app-private storage. The settings and memory hold no money and sit in
 * private preferences. Nothing here is backed up or sent anywhere (FR-85).
 */
class AlertStore(
    context: Context,
    private val wrapper: KeyWrapper = KeystoreKeyWrapper(KEY_ALIAS),
) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    private val file = File(context.noBackupFilesDir, FILE)

    fun readState(): String? = prefs.getString(STATE, null)

    fun writeState(json: String) {
        prefs.edit { putString(STATE, json) }
    }

    @Synchronized
    fun schedule(): List<ScheduledAlert> =
        try {
            if (!file.exists()) {
                emptyList()
            } else {
                Alerts.parse(String(wrapper.unwrap(WrappedKey.decode(file.readBytes())), Charsets.UTF_8))
            }
        } catch (e: Exception) {
            // A lost key or a damaged file: the app plans every alert again
            // the next time it opens.
            emptyList()
        }

    @Synchronized
    fun saveSchedule(alerts: List<ScheduledAlert>) {
        if (alerts.isEmpty()) {
            file.delete()
            return
        }
        val bytes = wrapper.wrap(Alerts.toJson(alerts).toByteArray(Charsets.UTF_8)).encode()
        val tmp = File(file.parentFile, "$FILE.tmp")
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(file)) {
            file.delete()
            tmp.renameTo(file)
        }
    }

    @Synchronized
    fun remove(id: String) {
        val left = schedule().filterNot { it.id == id }
        saveSchedule(left)
    }

    @Synchronized
    fun clearAll() {
        prefs.clearAndCheckCommit()
        for (target in listOf(file, File(file.parentFile, "$FILE.tmp"))) {
            check(!target.exists() || target.delete())
        }
        KeystoreKeyWrapper.deleteAlias(KEY_ALIAS)
    }

    companion object {
        private const val PREFS = "payplan_alerts"
        private const val STATE = "state"
        private const val FILE = "alerts.bin"
        const val KEY_ALIAS = "payplan_alerts_kek"
    }
}
