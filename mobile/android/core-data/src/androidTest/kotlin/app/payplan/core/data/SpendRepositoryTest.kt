package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.LocalSpendRepository
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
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

/** Spends on the encrypted database (FR-25). */
@RunWith(AndroidJUnit4::class)
class SpendRepositoryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-spends.db"
    private val alias = "payplan_test_spends_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")
    private lateinit var db: PayPlanDatabase
    private val repo by lazy {
        LocalSpendRepository({ db }, Clock.fixed(Instant.parse("2026-12-10T13:00:00Z"), ZoneId.of("Asia/Kolkata")))
    }

    private fun spend(
        paise: Long,
        day: Int,
        note: String? = null,
        paymentMethod: PaymentMethod? = null,
    ) = Spend(
        amountPaise = paise,
        bucketName = "Spend",
        bucketKind = BucketKind.Spend,
        note = note,
        spentOn = LocalDate.of(2026, 12, day),
        paymentMethod = paymentMethod,
    )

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
    fun spendsAreKeptExactlyAndListedNewestFirstWithinTheDates() =
        runBlocking {
            val tea = repo.add(spend(2_000, 3, paymentMethod = PaymentMethod.Cash))
            val rent = repo.add(spend(400_050, 9, note = "  shoes  ", paymentMethod = PaymentMethod.Upi))
            repo.add(spend(10_000, 15))

            val list = repo.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 9))
            assertEquals(listOf(rent, tea), list.map { it.id })
            assertEquals(400_050L, list[0].amountPaise)
            assertEquals("shoes", list[0].note)
            assertEquals(LocalDate.of(2026, 12, 9), list[0].spentOn)
            assertEquals(PaymentMethod.Upi, list[0].paymentMethod)
            assertEquals(PaymentMethod.Cash, list[1].paymentMethod)
        }

    @Test
    fun aDeletedSpendIsGone() =
        runBlocking {
            val id = repo.add(spend(2_000, 3))
            repo.delete(id)
            assertTrue(repo.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).isEmpty())
        }

    @Test
    fun anInvalidSpendIsNeverSaved() {
        assertThrows(IllegalArgumentException::class.java) { runBlocking { repo.add(spend(0, 3)) } }
    }
}
