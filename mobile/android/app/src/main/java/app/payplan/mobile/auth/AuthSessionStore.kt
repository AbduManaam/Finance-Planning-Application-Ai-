package app.payplan.mobile.auth

import android.content.Context
import app.payplan.core.data.security.KeyWrapper
import app.payplan.core.data.security.KeystoreKeyWrapper
import app.payplan.core.data.security.WrappedKey
import org.json.JSONObject
import java.io.File
import java.util.Locale
import java.util.UUID

/**
 * Encrypted on-device storage for backend authentication tokens and the
 * persistent installation UUIDv4 (ADR-0006, B11.1).
 *
 * Uses Android Keystore AES-GCM key wrapping ([KeystoreKeyWrapper]) inside
 * `noBackupFilesDir` so tokens are hardware-backed, excluded from Android
 * Auto Backup, and strictly isolated from the SQLCipher financial database.
 */
class AuthSessionStore(
    private val dir: File,
    private val wrapper: KeyWrapper = KeystoreKeyWrapper(KEY_ALIAS),
) {
    constructor(
        context: Context,
        wrapper: KeyWrapper = KeystoreKeyWrapper(KEY_ALIAS),
    ) : this(context.noBackupFilesDir, wrapper)

    private val sessionFile = File(dir, SESSION_FILE)
    private val sessionTmpFile = File(dir, "$SESSION_FILE.tmp")
    private val installFile = File(dir, INSTALL_FILE)
    private val installTmpFile = File(dir, "$INSTALL_FILE.tmp")

    data class StoredSession(
        val accessToken: String,
        val refreshToken: String,
        val sessionId: String,
        val expiresAt: String,
        val authMethod: String,
    )

    @Synchronized
    fun getOrCreateInstallationId(): String {
        if (installFile.exists()) {
            val existing = installFile.readText(Charsets.UTF_8).trim().lowercase(Locale.ROOT)
            if (UUID_V4_REGEX.matches(existing)) {
                return existing
            }
        }
        val generated = UUID.randomUUID().toString().lowercase(Locale.ROOT)
        writeAtomically(installFile, installTmpFile, generated.toByteArray(Charsets.UTF_8))
        return generated
    }

    @Synchronized
    fun saveSession(session: StoredSession) {
        val json =
            JSONObject()
                .put(KEY_ACCESS, session.accessToken)
                .put(KEY_REFRESH, session.refreshToken)
                .put(KEY_SESSION_ID, session.sessionId)
                .put(KEY_EXPIRES_AT, session.expiresAt)
                .put(KEY_AUTH_METHOD, session.authMethod)
                .toString()
        val encrypted = wrapper.wrap(json.toByteArray(Charsets.UTF_8)).encode()
        writeAtomically(sessionFile, sessionTmpFile, encrypted)
    }

    @Synchronized
    fun loadSession(): StoredSession? {
        if (!sessionFile.exists()) {
            return null
        }
        return try {
            val raw = wrapper.unwrap(WrappedKey.decode(sessionFile.readBytes()))
            val obj = JSONObject(String(raw, Charsets.UTF_8))
            val access = obj.optString(KEY_ACCESS, "")
            val refresh = obj.optString(KEY_REFRESH, "")
            val sessionId = obj.optString(KEY_SESSION_ID, "")
            val expiresAt = obj.optString(KEY_EXPIRES_AT, "")
            val authMethod = obj.optString(KEY_AUTH_METHOD, "")
            if (access.isEmpty() || refresh.isEmpty() || sessionId.isEmpty()) {
                null
            } else {
                StoredSession(access, refresh, sessionId, expiresAt, authMethod)
            }
        } catch (_: Exception) {
            null
        }
    }

    /** Wipes only auth tokens; preserves installation ID and financial SQLCipher data. */
    @Synchronized
    fun clearSession() {
        for (target in listOf(sessionFile, sessionTmpFile)) {
            check(!target.exists() || target.delete()) { "Could not delete auth session file" }
        }
    }

    private fun writeAtomically(
        target: File,
        tmp: File,
        bytes: ByteArray,
    ) {
        target.parentFile?.mkdirs()
        tmp.writeBytes(bytes)
        if (!tmp.renameTo(target)) {
            if (target.exists()) {
                check(target.delete()) { "Could not replace auth file" }
            }
            check(tmp.renameTo(target)) { "Could not commit auth file" }
        }
    }

    companion object {
        const val KEY_ALIAS = "payplan_auth_session_kek"
        private const val SESSION_FILE = "auth_session.bin"
        private const val INSTALL_FILE = "auth_installation_id"
        private const val KEY_ACCESS = "access_token"
        private const val KEY_REFRESH = "refresh_token"
        private const val KEY_SESSION_ID = "session_id"
        private const val KEY_EXPIRES_AT = "expires_at"
        private const val KEY_AUTH_METHOD = "auth_method"
        private val UUID_V4_REGEX =
            Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$")
    }
}
