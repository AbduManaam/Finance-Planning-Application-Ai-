package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.ledger.Cycle
import app.payplan.core.data.ledger.CycleStart
import app.payplan.core.data.ledger.LocalCycleRepository
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Plan months on the encrypted database (FR-36–FR-38). */
@RunWith(AndroidJUnit4::class)
class CycleRepositoryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-cycles.db"
    private val alias = "payplan_test_cycles_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")
    private lateinit var db: PayPlanDatabase
    private val repo by lazy {
        LocalCycleRepository({ db }, Clock.fixed(Instant.parse("2026-12-10T13:00:00Z"), ZoneId.of("Asia/Kolkata")))
    }

    private fun day(
        month: Int,
        d: Int,
        year: Int = 2026,
    ) = LocalDate.of(year, month, d)

    @Before
    fun setUp() {
        context.deleteDatabase(dbName)
        keyFile.delete()
        db = PayPlanDatabase.open(context, dbName, DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias)))
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(dbName)
        keyFile.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun theFirstMonthIsKeptAndAPayDateStartsOnlyOnce() =
        runBlocking {
            assertNull(repo.current())
            val dec = Cycle(scheduled = day(12, 1), start = day(12, 15), end = day(12, 31), partial = true)
            val started = repo.start(dec) as CycleStart.Started
            assertEquals(dec.copy(id = started.cycle.id), repo.current())
            assertTrue(repo.start(dec.copy(start = day(12, 16))) is CycleStart.AlreadyStarted)
            assertEquals(day(12, 15), repo.current()!!.start)
            assertTrue(repo.current()!!.partial)
        }

    @Test
    fun anEarlySalaryClosesTheRunningMonthTheDayBefore() =
        runBlocking {
            val dec = repo.start(Cycle(scheduled = day(12, 1), start = day(12, 1), end = day(12, 31))) as CycleStart.Started
            // FR-38: January's salary arrives on 28 December.
            repo.start(Cycle(scheduled = day(1, 1, 2027), start = day(12, 28), end = day(1, 31, 2027)))
            assertEquals(day(12, 28), repo.current()!!.start)
            db.query("SELECT endEpochDay FROM cycles WHERE id = ${dec.cycle.id}", null).use { c ->
                c.moveToFirst()
                assertEquals(day(12, 27).toEpochDay(), c.getLong(0))
            }
        }
}
