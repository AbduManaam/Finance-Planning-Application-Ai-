package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.db.ProfileEntity
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore

/** NFR-8 on a real device: SQLCipher + an Android Keystore-wrapped key. */
@RunWith(AndroidJUnit4::class)
class EncryptedDatabaseTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-payplan.db"
    private val alias = "payplan_test_kek"
    private lateinit var keyFile: File

    private val profile =
        ProfileEntity(language = "ml", persona = "buddy", dailyFloorPaise = 20_000L, appLockEnabled = true)

    @Before
    fun clean() {
        keyFile = File(context.noBackupFilesDir, "test-payplan.db.key")
        context.deleteDatabase(dbName)
        keyFile.delete()
    }

    @After
    fun tearDown() {
        clean()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    private fun provider() = DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias))

    @Test
    fun dataSurvivesCloseAndReopen() =
        runBlocking {
            PayPlanDatabase.open(context, dbName, provider()).apply {
                profileDao().upsert(profile)
                close()
            }
            val db = PayPlanDatabase.open(context, dbName, provider())
            assertEquals(profile, db.profileDao().get())
            db.close()
        }

    @Test
    fun databaseFileIsNotPlainSqlite() =
        runBlocking {
            PayPlanDatabase.open(context, dbName, provider()).apply {
                profileDao().upsert(profile)
                close()
            }
            val header =
                ByteArray(16).also { buf ->
                    context.getDatabasePath(dbName).inputStream().use { it.read(buf) }
                }
            assertFalse(
                "file starts with the plain SQLite header",
                header.contentEquals("SQLite format 3\u0000".toByteArray()),
            )
            val bytes = context.getDatabasePath(dbName).readBytes()
            assertFalse("profile text readable in the file", String(bytes, Charsets.ISO_8859_1).contains("buddy"))
        }

    @Test
    fun wrongKeyCannotOpenTheDatabase() =
        runBlocking {
            PayPlanDatabase.open(context, dbName, provider()).apply {
                profileDao().upsert(profile)
                close()
            }
            val otherKeyFile = File(context.noBackupFilesDir, "other.key").apply { delete() }
            val wrongKey = DatabaseKeyProvider(otherKeyFile, KeystoreKeyWrapper(alias))
            val wrongDb = PayPlanDatabase.open(context, dbName, wrongKey)
            val error =
                try {
                    runCatching { wrongDb.profileDao().get() }.exceptionOrNull()
                } finally {
                    wrongDb.close()
                    otherKeyFile.delete()
                }
            assertNotNull("opening with another key must fail", error)
        }

    @Test
    fun keystoreWrapRoundTrips() {
        val wrapper = KeystoreKeyWrapper(alias)
        val plain = ByteArray(32) { it.toByte() }
        val wrapped = wrapper.wrap(plain)
        assertFalse(wrapped.ciphertext.contentEquals(plain))
        assertArrayEquals(plain, wrapper.unwrap(wrapped))
    }
}
