package app.payplan.core.data.auth

import android.util.AtomicFile
import app.payplan.core.data.security.DatabaseKeyUnavailable
import app.payplan.core.data.security.KeyWrapper
import app.payplan.core.data.security.WrappedKey
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.security.GeneralSecurityException
import java.security.ProviderException
import java.time.Instant
import java.util.UUID

/**
 * Real sessions live in a separate Keystore-encrypted, atomic file in noBackupFilesDir.
 * Legacy local/fake Room sessions are never promoted into server-authenticated sessions.
 * The planner database and its migrations are unchanged.
 */
class SecureSessionStore(
    directory: File,
    private val wrapper: KeyWrapper,
    private val api: AuthTransport,
) : SessionStore {
    private val file = AtomicFile(File(directory, "auth-session.bin"))
    private val mutex = Mutex()
    private val state = MutableStateFlow<Session?>(null)
    private var loaded = false
    private var device = ""

    override fun observe(): Flow<Session?> =
        flow {
            withContext(Dispatchers.IO) { mutex.withLock { load() } }
            emitAll(state)
        }

    suspend fun deviceId(): String =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                load()
                device
            }
        }

    override suspend fun start(session: Session) =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                load()
                save(session)
            }
        }

    /** Server revocation must succeed before reporting a successful sign-out. */
    override suspend fun end() =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                load()
                state.value?.let {
                    api.post("logout", JSONObject().put("device_id", device).put("refresh_token", it.refreshToken))
                }
                save(null)
            }
        }

    /** Serialises refreshes to avoid two callers reusing the same rotating token. Never retries a rotation. */
    suspend fun accessToken(): String? =
        withContext(Dispatchers.IO) {
            mutex.withLock {
                load()
                val current = state.value ?: return@withLock null
                if (current.expiresAt.isAfter(
                        Instant.now().plusSeconds(REFRESH_MARGIN_SECONDS),
                    )
                ) {
                    return@withLock current.accessToken
                }
                try {
                    val next =
                        api
                            .post(
                                "refresh",
                                JSONObject().put("device_id", device).put("refresh_token", current.refreshToken),
                            ).toSession(current.phone, current.startedAt)
                    save(next)
                    next.accessToken
                } catch (e: AuthRejected) {
                    if (e.reason == "unauthorised") save(null)
                    throw e
                }
            }
        }

    private fun load() {
        if (loaded) return
        storageCall {
            // openRead/readFully restores AtomicFile's backup after an interrupted write.
            // Checking only baseFile.exists() first would skip that recovery on older Android versions.
            val encoded =
                try {
                    file.readFully()
                } catch (e: FileNotFoundException) {
                    if (file.baseFile.exists() || File(file.baseFile.path + ".bak").exists()) throw e
                    null
                }
            if (encoded != null) {
                val data = JSONObject(wrapper.unwrap(WrappedKey.decode(encoded)).toString(Charsets.UTF_8))
                device = data.getString("device_id")
                val session = data.optJSONObject("session")
                if (session != null && session.getLong("refresh_expires_at") > Instant.now().epochSecond) {
                    state.value =
                        session.toSession(
                            session.optString("phone").takeIf { it.isNotBlank() }?.let(PhoneNumber::fromE164),
                            Instant.ofEpochSecond(session.getLong("started_at")),
                        )
                }
            } else {
                device = UUID.randomUUID().toString()
                save(null)
            }
            loaded = true
        }
    }

    private fun save(session: Session?) {
        val data = JSONObject().put("device_id", device)
        session?.let {
            data.put(
                "session",
                JSONObject()
                    .put("phone", it.phone?.e164.orEmpty())
                    .put("started_at", it.startedAt.epochSecond)
                    .put("user_id", it.userId)
                    .put("provider", it.provider)
                    .put("access_token", it.accessToken)
                    .put("refresh_token", it.refreshToken)
                    .put("expires_at", it.expiresAt.epochSecond)
                    .put("refresh_expires_at", it.refreshExpiresAt.epochSecond),
            )
        }
        storageCall {
            val encrypted = wrapper.wrap(data.toString().toByteArray(Charsets.UTF_8)).encode()
            val output = file.startWrite()
            try {
                output.write(encrypted)
                file.finishWrite(output)
            } catch (e: IOException) {
                file.failWrite(output)
                throw e
            }
            state.value = session
        }
    }
}

private const val REFRESH_MARGIN_SECONDS = 30L

// Handle known storage/Keystore failures without swallowing cancellation or arbitrary programming errors.
@Suppress("ThrowsCount")
private inline fun <T> storageCall(block: () -> T): T =
    try {
        block()
    } catch (e: IOException) {
        throw DatabaseKeyUnavailable("Authentication storage unavailable", e)
    } catch (e: GeneralSecurityException) {
        throw DatabaseKeyUnavailable("Authentication key unavailable", e)
    } catch (e: ProviderException) {
        throw DatabaseKeyUnavailable("Authentication key unavailable", e)
    } catch (e: IllegalStateException) {
        throw DatabaseKeyUnavailable("Authentication storage unavailable", e)
    } catch (e: JSONException) {
        throw DatabaseKeyUnavailable("Invalid authentication storage", e)
    } catch (e: AuthUnavailable) {
        throw DatabaseKeyUnavailable("Invalid stored session", e)
    }
