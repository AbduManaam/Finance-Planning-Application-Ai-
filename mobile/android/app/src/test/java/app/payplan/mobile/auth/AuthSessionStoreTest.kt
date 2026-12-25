package app.payplan.mobile.auth

import android.content.Context
import app.payplan.core.data.security.KeyWrapper
import app.payplan.core.data.security.WrappedKey
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.lang.reflect.Proxy
import java.nio.file.Files

class AuthSessionStoreTest {
    private class FakeKeyWrapper : KeyWrapper {
        override fun wrap(plaintext: ByteArray): WrappedKey {
            val iv = ByteArray(12) { 7 }
            val cipher = ByteArray(plaintext.size) { i -> (plaintext[i].toInt() xor 0x5A).toByte() }
            return WrappedKey(iv = iv, ciphertext = cipher)
        }

        override fun unwrap(wrapped: WrappedKey): ByteArray =
            ByteArray(wrapped.ciphertext.size) { i -> (wrapped.ciphertext[i].toInt() xor 0x5A).toByte() }
    }

    private fun testContext(dir: File): Context =
        Proxy.newProxyInstance(Context::class.java.classLoader, arrayOf(Context::class.java)) { _, method, _ ->
            when (method.name) {
                "getNoBackupFilesDir" -> dir
                else -> error("Unexpected Context call: ${method.name}")
            }
        } as Context

    @Test
    fun `installation id is canonical lowercase UUIDv4 and persists across clearSession`() {
        val dir = Files.createTempDirectory("payplan-auth-test").toFile()
        try {
            val store = AuthSessionStore(testContext(dir), FakeKeyWrapper())
            val id1 = store.getOrCreateInstallationId()
            val id2 = store.getOrCreateInstallationId()
            assertEquals(id1, id2)
            assertTrue(Regex("^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$").matches(id1))

            val session =
                AuthSessionStore.StoredSession(
                    accessToken = "acc-1",
                    refreshToken = "ref-1",
                    sessionId = "sess-1",
                    expiresAt = "2027-01-10T00:00:00Z",
                    authMethod = "password",
                )
            store.saveSession(session)
            val loaded = store.loadSession()
            assertNotNull(loaded)
            assertEquals(session, loaded)

            store.clearSession()
            assertNull(store.loadSession())
            assertEquals(id1, store.getOrCreateInstallationId())
        } finally {
            dir.deleteRecursively()
        }
    }

    @Test
    fun `corrupted session file returns null cleanly`() {
        val dir = Files.createTempDirectory("payplan-auth-corrupt").toFile()
        try {
            val store = AuthSessionStore(testContext(dir), FakeKeyWrapper())
            File(dir, "auth_session.bin").writeBytes(byteArrayOf(1, 2, 3, 4))
            assertNull(store.loadSession())
        } finally {
            dir.deleteRecursively()
        }
    }
}
