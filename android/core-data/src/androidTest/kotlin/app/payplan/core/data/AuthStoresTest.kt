package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.auth.LocalLoginAttemptStore
import app.payplan.core.data.auth.LocalSessionStore
import app.payplan.core.data.auth.LoginAttempts
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.data.auth.Session
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore
import java.time.Instant

/** FR-1 storage: the lock and the session survive closing the app (encrypted database). */
@RunWith(AndroidJUnit4::class)
class AuthStoresTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-auth.db"
    private val alias = "payplan_test_auth_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")
    private val phone = PhoneNumber.parseIndian("9876543210")!!
    private lateinit var db: PayPlanDatabase

    private fun open() = PayPlanDatabase.open(context, dbName, DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias)))

    @Before
    fun setUp() {
        context.deleteDatabase(dbName)
        keyFile.delete()
        db = open()
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(dbName)
        keyFile.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun lockSurvivesReopeningTheDatabase() =
        runBlocking {
            val locked = LoginAttempts(failures = 0, lockedUntil = Instant.parse("2026-12-01T10:15:00Z"))
            LocalLoginAttemptStore { db }.set(phone, locked)
            db.close()
            db = open()
            assertEquals(locked, LocalLoginAttemptStore { db }.get(phone))
        }

    @Test
    fun unknownNumberHasNoAttempts() =
        runBlocking {
            assertEquals(LoginAttempts.NONE, LocalLoginAttemptStore { db }.get(phone))
        }

    @Test
    fun sessionStartsAndEnds() =
        runBlocking {
            val sessions = LocalSessionStore { db }
            assertNull(sessions.observe().first())
            val session = Session(phone, Instant.parse("2026-12-01T10:00:00Z"))
            sessions.start(session)
            assertEquals(session, sessions.observe().first())
            sessions.end()
            assertNull(sessions.observe().first())
        }
}
