package app.payplan.core.data.security

import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.ProviderException
import java.security.SecureRandom

/** Raised when the stored database key cannot be read or decrypted. */
class DatabaseKeyUnavailable(
    message: String,
    cause: Throwable? = null,
) : IllegalStateException(message, cause)

/** Encrypts and decrypts the database key with a key the app cannot export. */
interface KeyWrapper {
    fun wrap(plain: ByteArray): WrappedKey

    fun unwrap(wrapped: WrappedKey): ByteArray
}

/** An encrypted database key: GCM [iv] and [ciphertext] (which includes the tag). */
class WrappedKey(
    val iv: ByteArray,
    val ciphertext: ByteArray,
) {
    /** File format: version byte, IV length, IV, ciphertext. */
    fun encode(): ByteArray =
        ByteBuffer
            .allocate(2 + iv.size + ciphertext.size)
            .put(FORMAT_VERSION)
            .put(iv.size.toByte())
            .put(iv)
            .put(ciphertext)
            .array()

    companion object {
        private const val FORMAT_VERSION: Byte = 1
        private const val MAX_IV_BYTES = 32

        fun decode(bytes: ByteArray): WrappedKey {
            if (bytes.size < 2 || bytes[0] != FORMAT_VERSION) throw DatabaseKeyUnavailable("unknown key file format")
            val ivLength = bytes[1].toInt()
            if (ivLength !in 1..MAX_IV_BYTES ||
                bytes.size <= 2 + ivLength
            ) {
                throw DatabaseKeyUnavailable("truncated key file")
            }
            return WrappedKey(bytes.copyOfRange(2, 2 + ivLength), bytes.copyOfRange(2 + ivLength, bytes.size))
        }
    }
}

/**
 * Supplies the 256-bit SQLCipher key (NFR-8). The key is generated once with
 * [SecureRandom], encrypted by [wrapper] (an Android Keystore key in
 * production) and only that encrypted form is written to [keyFile], flushed
 * to disk before it replaces any previous file. The raw key never touches
 * storage.
 *
 * Losing the key is reported, never papered over: if the Keystore key is
 * gone, the key file is unreadable, or the key file is missing while
 * [databaseFile] still exists, [getOrCreateKey] throws
 * [DatabaseKeyUnavailable]. Recovery is the end-to-end encrypted backup
 * (ADR-0001, ADR-0005), never a silent new empty database.
 */
class DatabaseKeyProvider(
    private val keyFile: File,
    private val wrapper: KeyWrapper,
    private val databaseFile: File? = null,
    private val random: SecureRandom = SecureRandom(),
) {
    @Synchronized
    fun getOrCreateKey(): ByteArray =
        when {
            keyFile.exists() -> readKey()
            databaseFile?.exists() == true ->
                throw DatabaseKeyUnavailable("database exists but its key file is missing")
            else -> createKey()
        }

    private fun readKey(): ByteArray =
        keystoreCall("cannot read or decrypt the database key") {
            wrapper.unwrap(WrappedKey.decode(keyFile.readBytes()))
        }

    private fun createKey(): ByteArray {
        val raw = ByteArray(KEY_BYTES).also(random::nextBytes)
        val encoded = keystoreCall("cannot encrypt the database key") { wrapper.wrap(raw).encode() }
        keyFile.parentFile?.mkdirs()
        val tmp = File(keyFile.parentFile, "${keyFile.name}.tmp")
        try {
            FileOutputStream(tmp).use { out ->
                out.write(encoded)
                out.fd.sync() // durable before the rename makes it visible
            }
        } catch (e: IOException) {
            tmp.delete()
            throw DatabaseKeyUnavailable("cannot store the database key", e)
        }
        if (!tmp.renameTo(keyFile)) {
            tmp.delete()
            throw DatabaseKeyUnavailable("cannot store the database key")
        }
        return raw
    }

    /**
     * Android Keystore reports failures as checked GeneralSecurityException
     * but also as unchecked ProviderException / IllegalStateException on some
     * devices; all of them mean "no usable key".
     */
    private inline fun <T> keystoreCall(
        what: String,
        block: () -> T,
    ): T =
        try {
            block()
        } catch (e: DatabaseKeyUnavailable) {
            throw e
        } catch (e: IOException) {
            throw DatabaseKeyUnavailable(what, e)
        } catch (e: GeneralSecurityException) {
            throw DatabaseKeyUnavailable(what, e)
        } catch (e: ProviderException) {
            throw DatabaseKeyUnavailable(what, e)
        } catch (e: IllegalStateException) {
            throw DatabaseKeyUnavailable(what, e)
        }

    companion object {
        const val KEY_BYTES = 32
    }
}
