package app.payplan.core.data.security

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.security.ProviderException
import javax.crypto.Cipher
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/** JDK AES-GCM with a fixed key: stands in for the Android Keystore on the JVM. */
private class FakeWrapper(
    keyByte: Byte = 7,
) : KeyWrapper {
    private val key = SecretKeySpec(ByteArray(32) { keyByte }, "AES")

    override fun wrap(plain: ByteArray): WrappedKey {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding").apply { init(Cipher.ENCRYPT_MODE, key) }
        return WrappedKey(cipher.iv, cipher.doFinal(plain))
    }

    override fun unwrap(wrapped: WrappedKey): ByteArray {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, wrapped.iv))
        return cipher.doFinal(wrapped.ciphertext)
    }
}

class DatabaseKeyProviderTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun keyFile() = File(tmp.root, "keys/payplan.db.key")

    @Test
    fun createsA256BitKeyOnceAndReturnsTheSameKeyAfterwards() {
        val first = DatabaseKeyProvider(keyFile(), FakeWrapper()).getOrCreateKey()
        val second = DatabaseKeyProvider(keyFile(), FakeWrapper()).getOrCreateKey()
        assertEquals(DatabaseKeyProvider.KEY_BYTES, first.size)
        assertArrayEquals(first, second)
    }

    @Test
    fun rawKeyNeverReachesStorage() {
        val key = DatabaseKeyProvider(keyFile(), FakeWrapper()).getOrCreateKey()
        val stored = keyFile().readBytes()
        assertFalse("raw key found in key file", stored.asList().windowed(key.size).any { it == key.asList() })
        assertFalse("temporary file left behind", File(keyFile().parentFile, "payplan.db.key.tmp").exists())
    }

    @Test
    fun differentInstallsGetDifferentKeys() {
        val a = DatabaseKeyProvider(File(tmp.root, "a.key"), FakeWrapper()).getOrCreateKey()
        val b = DatabaseKeyProvider(File(tmp.root, "b.key"), FakeWrapper()).getOrCreateKey()
        assertFalse(a.contentEquals(b))
    }

    @Test
    fun wrongWrappingKeyIsReportedNotSilentlyReplaced() {
        DatabaseKeyProvider(keyFile(), FakeWrapper(keyByte = 1)).getOrCreateKey()
        val before = keyFile().readBytes()
        val thrown =
            runCatching {
                DatabaseKeyProvider(
                    keyFile(),
                    FakeWrapper(keyByte = 2),
                ).getOrCreateKey()
            }.exceptionOrNull()
        assertTrue("got $thrown", thrown is DatabaseKeyUnavailable)
        assertArrayEquals("key file must be left untouched", before, keyFile().readBytes())
    }

    @Test
    fun corruptOrTruncatedKeyFilesAreRejected() {
        for (bytes in listOf(byteArrayOf(), byteArrayOf(9, 12, 1, 2), byteArrayOf(1, 12, 1, 2, 3))) {
            keyFile().parentFile!!.mkdirs()
            keyFile().writeBytes(bytes)
            val thrown =
                runCatching {
                    DatabaseKeyProvider(
                        keyFile(),
                        FakeWrapper(),
                    ).getOrCreateKey()
                }.exceptionOrNull()
            assertTrue("${bytes.toList()} -> $thrown", thrown is DatabaseKeyUnavailable)
        }
    }

    @Test
    fun missingKeyFileWithExistingDatabaseIsReportedNotReplaced() {
        val db = File(tmp.root, "payplan.db").apply { writeBytes(byteArrayOf(1, 2, 3)) }
        val thrown =
            runCatching { DatabaseKeyProvider(keyFile(), FakeWrapper(), databaseFile = db).getOrCreateKey() }
                .exceptionOrNull()
        assertTrue("got $thrown", thrown is DatabaseKeyUnavailable)
        assertFalse("no new key may be created", keyFile().exists())
    }

    @Test
    fun uncheckedKeystoreFailuresBecomeDatabaseKeyUnavailable() {
        val failing =
            object : KeyWrapper {
                override fun wrap(plain: ByteArray): WrappedKey = throw ProviderException("Keystore operation failed")

                override fun unwrap(wrapped: WrappedKey): ByteArray = error("keystore busy")
            }
        val onCreate = runCatching { DatabaseKeyProvider(keyFile(), failing).getOrCreateKey() }.exceptionOrNull()
        assertTrue("create: $onCreate", onCreate is DatabaseKeyUnavailable)
        assertFalse("no key file after a failed create", keyFile().exists())

        DatabaseKeyProvider(keyFile(), FakeWrapper()).getOrCreateKey()
        val onRead = runCatching { DatabaseKeyProvider(keyFile(), failing).getOrCreateKey() }.exceptionOrNull()
        assertTrue("read: $onRead", onRead is DatabaseKeyUnavailable)
    }

    @Test
    fun wrappedKeyFormatRoundTrips() {
        val w = WrappedKey(ByteArray(12) { it.toByte() }, ByteArray(48) { (it * 3).toByte() })
        val decoded = WrappedKey.decode(w.encode())
        assertArrayEquals(w.iv, decoded.iv)
        assertArrayEquals(w.ciphertext, decoded.ciphertext)
    }
}
