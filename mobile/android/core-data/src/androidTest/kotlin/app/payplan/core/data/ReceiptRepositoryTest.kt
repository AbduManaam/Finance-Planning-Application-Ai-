package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.receipts.LocalReceiptRepository
import app.payplan.core.data.receipts.NewReceipt
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

/** Bill and receipt photo metadata stored on the encrypted database (FR-106, M13). */
@RunWith(AndroidJUnit4::class)
class ReceiptRepositoryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-receipts.db"
    private val alias = "payplan_test_receipts_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")

    private val now = Instant.parse("2026-12-10T10:00:00Z")
    private val clock = Clock.fixed(now, ZoneId.of("Asia/Kolkata"))
    private lateinit var db: PayPlanDatabase
    private val repo by lazy { LocalReceiptRepository({ db }, clock) }

    @Before
    fun setUp() {
        db =
            PayPlanDatabase.open(
                context,
                dbName,
                DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias), context.getDatabasePath(dbName)),
            )
    }

    @After
    fun tearDown() {
        if (::db.isInitialized) db.close()
        context.deleteDatabase(dbName)
        keyFile.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun `saves, searches, filters by spend, and deletes receipt metadata`() =
        runBlocking {
            val id1 =
                repo.save(
                    NewReceipt(
                        spendId = 12L,
                        title = "Fridge warranty bill",
                        merchant = "Reliance Digital",
                        amountPaise = 3_200_000L,
                        category = "shopping",
                        warrantyUntil = LocalDate.of(2028, 12, 10),
                        note = "Serial #442",
                        filePath = "/data/user/0/app.payplan/files/receipts/fridge.jpg",
                        fileSizeBytes = 94_200L,
                    ),
                )
            val id2 =
                repo.save(
                    NewReceipt(
                        title = "Apollo pharmacy bill",
                        merchant = "Apollo",
                        amountPaise = 65_000L,
                        category = "health",
                        filePath = "/data/user/0/app.payplan/files/receipts/apollo.jpg",
                        fileSizeBytes = 41_100L,
                    ),
                )

            assertEquals(listOf(id2, id1), repo.list().map { it.id })
            assertEquals(listOf(id1), repo.search("Reliance").map { it.id })
            assertEquals(listOf(id2), repo.search("health").map { it.id })
            assertEquals(listOf(id1), repo.forSpend(12L).map { it.id })

            val deleted = repo.delete(id1)
            assertEquals("/data/user/0/app.payplan/files/receipts/fridge.jpg", deleted?.filePath)
            assertNull(repo.delete(id1))
            assertEquals(listOf(id2), repo.list().map { it.id })
        }
}
