package app.payplan.core.data

import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.auth.AuthTransport
import app.payplan.core.data.auth.AuthUnavailable
import app.payplan.core.data.auth.SecureSessionStore
import app.payplan.core.data.auth.Session
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore
import java.time.Instant
import java.util.UUID

@RunWith(AndroidJUnit4::class)
class SecureSessionStoreTest {
    @Test
    fun credentialsAreEncryptedAndSurviveRestartWhileLogoutFailureKeepsTheSession() =
        runBlocking {
            fixture { directory, wrapper ->
                var offline = true
                val transport =
                    object : AuthTransport {
                        override suspend fun post(
                            path: String,
                            body: JSONObject,
                        ): JSONObject {
                            if (offline) throw AuthUnavailable("offline")
                            return JSONObject()
                        }
                    }
                val first = SecureSessionStore(directory, wrapper, transport)
                val id = first.deviceId()
                val session = session()
                first.start(session)
                val bytes = File(directory, "auth-session.bin").readBytes().toString(Charsets.UTF_8)
                assertFalse(bytes.contains(session.refreshToken))
                assertFalse(bytes.contains(session.accessToken))
                val saved = File(directory, "auth-session.bin")
                assertTrue(saved.renameTo(File(directory, "auth-session.bin.bak")))
                val reopened = SecureSessionStore(directory, wrapper, transport)
                assertEquals(id, reopened.deviceId())
                assertEquals(session, reopened.observe().first())
                try {
                    reopened.end()
                    fail("offline logout must not claim success")
                } catch (_: AuthUnavailable) {
                    assertEquals(session, reopened.observe().first())
                }
                offline = false
                reopened.end()
                assertNull(SecureSessionStore(directory, wrapper, transport).observe().first())
            }
        }

    @Test
    fun concurrentCallersRotateOnlyOnce() =
        runBlocking {
            fixture { directory, wrapper ->
                var refreshes = 0
                val transport =
                    object : AuthTransport {
                        override suspend fun post(
                            path: String,
                            body: JSONObject,
                        ): JSONObject {
                            assertEquals("refresh", path)
                            refreshes++
                            delay(10)
                            return JSONObject()
                                .put("user_id", "user")
                                .put("provider", "google")
                                .put("access_token", "new-access")
                                .put("refresh_token", "b".repeat(TOKEN_LENGTH))
                                .put("expires_at", Instant.now().plusSeconds(ACCESS_SECONDS).epochSecond)
                                .put("refresh_expires_at", Instant.now().plusSeconds(SESSION_SECONDS).epochSecond)
                        }
                    }
                val store = SecureSessionStore(directory, wrapper, transport)
                store.start(session().copy(expiresAt = Instant.EPOCH))
                val tokens = listOf(async { store.accessToken() }, async { store.accessToken() }).awaitAll()
                assertEquals(listOf("new-access", "new-access"), tokens)
                assertEquals(1, refreshes)
            }
        }

    private suspend fun fixture(block: suspend (File, KeystoreKeyWrapper) -> Unit) {
        val context = ApplicationProvider.getApplicationContext<android.content.Context>()
        val id = UUID.randomUUID().toString()
        val directory = File(context.noBackupFilesDir, "auth-test-$id").apply { mkdirs() }
        val alias = "payplan_auth_test_$id"
        try {
            block(directory, KeystoreKeyWrapper(alias))
        } finally {
            directory.deleteRecursively()
            KeyStore.getInstance("AndroidKeyStore").apply {
                load(null)
                deleteEntry(alias)
            }
        }
    }

    private fun session(): Session =
        Session(
            null,
            Instant.ofEpochSecond(Instant.now().epochSecond),
            "user",
            "google",
            "test-access-token",
            "a".repeat(TOKEN_LENGTH),
            Instant.ofEpochSecond(Instant.now().epochSecond + ACCESS_SECONDS),
            Instant.ofEpochSecond(Instant.now().epochSecond + SESSION_SECONDS),
        )

    private companion object {
        const val TOKEN_LENGTH = 43
        const val ACCESS_SECONDS = 900L
        const val SESSION_SECONDS = 86400L
    }
}
