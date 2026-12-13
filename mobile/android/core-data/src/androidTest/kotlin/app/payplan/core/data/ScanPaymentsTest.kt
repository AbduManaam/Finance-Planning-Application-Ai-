package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.LocalSpendRepository
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.SpendSource
import app.payplan.core.data.scanpay.LocalScanPayments
import app.payplan.core.data.scanpay.ScanAnswerRejected
import app.payplan.core.data.scanpay.ScanStart
import app.payplan.core.data.scanpay.ScanStatus
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import app.payplan.core.data.sms.CaptureOutcome
import app.payplan.core.data.sms.CapturedSms
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsDirection
import app.payplan.core.data.sms.SmsKind
import app.payplan.core.data.sms.SmsStatus
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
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

/** Scan & Pay hand-offs and their bank SMS match on the encrypted database (FR-68–FR-70). */
@RunWith(AndroidJUnit4::class)
class ScanPaymentsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-scan.db"
    private val alias = "payplan_test_scan_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")

    /** 10 Dec 2026, 18:30 in India. */
    private val handOff = Instant.parse("2026-12-10T13:00:00Z")
    private val minute = 60L * 1000
    private val clock = Clock.fixed(handOff, ZoneId.of("Asia/Kolkata"))
    private lateinit var db: PayPlanDatabase
    private val scans by lazy { LocalScanPayments({ db }, clock) }
    private val inbox by lazy { LocalSmsInbox({ db }, clock) }
    private val spends by lazy { LocalSpendRepository({ db }, clock) }
    private val today = LocalDate.of(2026, 12, 10)

    /** Fresh Mart ₹540 from Spend (FR-68 acceptance). */
    private val freshMart = ScanStart("Fresh Mart", 54_000, "Spend", BucketKind.Spend, "food")

    private fun debit(
        hash: String,
        paise: Long = 54_000,
        at: Long = handOff.toEpochMilli() + minute,
        kind: SmsKind = SmsKind.Normal,
    ) = CapturedSms(hash, SmsDirection.Debit, kind, paise, "FRESHMART", "1234", at)

    private suspend fun record(sms: CapturedSms) = (inbox.capture(sms) as CaptureOutcome.Recorded).txn

    @Before
    fun setUp() {
        context.deleteDatabase(dbName)
        keyFile.delete()
        db = PayPlanDatabase.open(context, dbName, DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias)))
        runBlocking { inbox.setEnabled(true) }
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(dbName)
        keyFile.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun aHandOffAddsNothingUntilTheUserSaysTheyPaid() =
        runBlocking<Unit> {
            scans.start(freshMart)
            assertEquals(ScanStatus.Opened, scans.recent().single().status)
            assertTrue(spends.between(today, today).isEmpty())
        }

    @Test
    fun notPaidCancelsAndAddsNoSpend() =
        runBlocking<Unit> {
            val id = scans.start(freshMart)
            assertEquals(ScanStatus.Cancelled, scans.confirm(id, paid = false).status)
            assertTrue(spends.between(today, today).isEmpty())
            // Answered once: a second answer is refused.
            assertThrows(ScanAnswerRejected::class.java) { runBlocking { scans.confirm(id, paid = true) } }
        }

    @Test
    fun paidAddsAScanSpendThatTheBankSmsThenMatches() =
        runBlocking<Unit> {
            val id = scans.start(freshMart)
            val paid = scans.confirm(id, paid = true)
            assertEquals(ScanStatus.Pending, paid.status)
            val spend = spends.between(today, today).single()
            assertEquals(54_000L, spend.amountPaise)
            assertEquals(SpendSource.Scan, spend.source)
            assertEquals(PaymentMethod.Upi, spend.paymentMethod)
            assertEquals("Fresh Mart", spend.note)

            val sms = record(debit("a"))
            // Pending record becomes Matched on SMS (FR-70), with no "which bucket?" question.
            assertEquals(SmsStatus.Tracked, sms.status)
            assertEquals(spend.id, sms.spendId)
            assertEquals(ScanStatus.Matched, scans.recent().single().status)
            assertEquals(0, inbox.pendingCount())
            assertEquals(1, spends.between(today, today).size)
        }

    @Test
    fun anSmsThatCameBeforeTheAnswerIsMatchedOnPaid() =
        runBlocking<Unit> {
            val id = scans.start(freshMart)
            val sms = record(debit("a"))
            assertEquals(SmsStatus.Pending, sms.status)

            assertEquals(ScanStatus.Matched, scans.confirm(id, paid = true).status)
            assertEquals(0, inbox.pendingCount())
            assertEquals(SmsStatus.Tracked, inbox.answered().single().status)
            assertEquals(1, spends.between(today, today).size)
        }

    @Test
    fun anotherAmountOrAnOlderDebitDoesNotMatch() =
        runBlocking<Unit> {
            record(debit("before", at = handOff.toEpochMilli() - 30 * minute))
            val id = scans.start(freshMart)
            assertEquals(ScanStatus.Pending, scans.confirm(id, paid = true).status)

            assertEquals(SmsStatus.Pending, record(debit("other", paise = 55_000)).status)
            assertEquals(ScanStatus.Pending, scans.recent().single().status)
            assertEquals(2, inbox.pendingCount())
        }

    @Test
    fun removingTheSpendCancelsThePaymentAndItsSms() =
        runBlocking<Unit> {
            val id = scans.start(freshMart)
            scans.confirm(id, paid = true)
            record(debit("a"))
            val spendId = spends.between(today, today).single().id

            inbox.spendDeleted(spendId)
            spends.delete(spendId)
            val payment = scans.recent().single()
            assertEquals(ScanStatus.Cancelled, payment.status)
            assertNull(payment.spendId)
            assertEquals(SmsStatus.Ignored, inbox.answered().single().status)
        }

    @Test
    fun undoingTheMatchKeepsTheSpendAndTheSmsWaits() =
        runBlocking<Unit> {
            val id = scans.start(freshMart)
            scans.confirm(id, paid = true)
            val sms = record(debit("a"))

            inbox.undo(sms.id)
            assertEquals(ScanStatus.Pending, scans.recent().single().status)
            assertEquals(1, spends.between(today, today).size)
            assertEquals(1, inbox.pendingCount())
        }

    @Test
    fun aFailedPaymentSmsLetsTheUserRemoveTheScanSpend() =
        runBlocking<Unit> {
            val id = scans.start(freshMart)
            scans.confirm(id, paid = true)
            record(debit("a"))
            val failed = record(debit("f", at = handOff.toEpochMilli() + 2 * minute, kind = SmsKind.Failed))
            assertEquals(SmsStatus.Pending, failed.status)

            inbox.applyMatch(failed.id)
            assertTrue(spends.between(today, today).isEmpty())
            assertEquals(ScanStatus.Cancelled, scans.recent().single().status)
        }
}
