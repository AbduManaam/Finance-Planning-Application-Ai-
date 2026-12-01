package app.payplan.core.data.security

import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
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
 * production) and only that encrypted form is written to [keyFile]. The raw
 * key never touches storage.
 *
 * If the Keystore key is gone (e.g. data restored onto another phone), the
 * stored key cannot be decrypted and [getOrCreateKey] throws
 * [DatabaseKeyUnavailable]; recovery is the end-to-end encrypted backup
 * (ADR-0001), never a silent new empty database.
 */
class DatabaseKeyProvider(
    private val keyFile: File,
    private val wrapper: KeyWrapper,
    private val random: SecureRandom = SecureRandom(),
) {
    @Synchronized
    fun getOrCreateKey(): ByteArray = if (keyFile.exists()) readKey() else createKey()

    private fun readKey(): ByteArray =
        try {
            wrapper.unwrap(WrappedKey.decode(keyFile.readBytes()))
        } catch (e: DatabaseKeyUnavailable) {
            throw e
        } catch (e: IOException) {
            throw DatabaseKeyUnavailable("cannot read the database key file", e)
        } catch (e: java.security.GeneralSecurityException) {
            throw DatabaseKeyUnavailable("cannot decrypt the database key", e)
        }

    private fun createKey(): ByteArray {
        val raw = ByteArray(KEY_BYTES).also(random::nextBytes)
        val tmp = File(keyFile.parentFile, "${keyFile.name}.tmp")
        keyFile.parentFile?.mkdirs()
        tmp.writeBytes(wrapper.wrap(raw).encode())
        if (!tmp.renameTo(keyFile)) {
            tmp.delete()
            throw DatabaseKeyUnavailable("cannot store the database key")
        }
        return raw
    }

    companion object {
        const val KEY_BYTES = 32
    }
}
