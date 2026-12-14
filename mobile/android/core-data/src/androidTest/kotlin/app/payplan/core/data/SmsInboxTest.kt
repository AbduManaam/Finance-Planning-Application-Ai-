package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.LocalSpendRepository
import app.payplan.core.data.ledger.PaymentMethod
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendSource
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import app.payplan.core.data.sms.CaptureOutcome
import app.payplan.core.data.sms.CapturedSms
import app.payplan.core.data.sms.LocalSmsInbox
import app.payplan.core.data.sms.SmsAnswerRejected
import app.payplan.core.data.sms.SmsDirection
import app.payplan.core.data.sms.SmsInstrument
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

/** Bank SMS items and the user's answers on the encrypted database (FR-27–FR-31, FR-78). */
@RunWith(AndroidJUnit4::class)
class SmsInboxTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-sms.db"
    private val alias = "payplan_test_sms_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")
    private val clock = Clock.fixed(Instant.parse("2026-12-10T13:00:00Z"), ZoneId.of("Asia/Kolkata"))
    private lateinit var db: PayPlanDatabase
    private val inbox by lazy { LocalSmsInbox({ db }, clock) }
    private val spends by lazy { LocalSpendRepository({ db }, clock) }

    /** 9 Dec 2026, 20:00 UTC: already 10 Dec in India. */
    private val evening = Instant.parse("2026-12-09T20:00:00Z").toEpochMilli()
    private val hour = 60L * 60 * 1000

    private fun sms(
        hash: String,
        direction: SmsDirection? = SmsDirection.Debit,
        kind: SmsKind? = SmsKind.Normal,
        paise: Long? = 45_000,
        who: String? = "ZUDIO",
        account: String? = "1234",
        at: Long = evening,
        instrument: SmsInstrument = SmsInstrument.Bank,
    ) = CapturedSms(hash, direction, kind, paise, who, account, at, instrument)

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
    fun nothingIsStoredWhileTrackingIsOff() =
        runBlocking<Unit> {
            inbox.setEnabled(false)
            assertEquals(CaptureOutcome.Disabled, inbox.capture(sms("a")))
            assertTrue(inbox.waiting().isEmpty())
        }

    @Test
    fun theSameSmsIsRecordedOnceEvenIfReceiverAndCatchUpBothSeeIt() =
        runBlocking<Unit> {
            record(sms("a"))
            assertEquals(CaptureOutcome.Duplicate, inbox.capture(sms("a")))
            assertEquals(1, inbox.pendingCount())
        }

    @Test
    fun aDebitWaitsAndTrackingItAddsAnSmsSpendOnTheLocalDay() =
        runBlocking<Unit> {
            val item = record(sms("a"))
            assertEquals(SmsStatus.Pending, item.status)
            val spendId = inbox.track(item.id, "Spend", BucketKind.Spend, null)

            val spend = spends.between(LocalDate.of(2026, 12, 10), LocalDate.of(2026, 12, 10)).single()
            assertEquals(spendId, spend.id)
            assertEquals(45_000L, spend.amountPaise)
            assertEquals(SpendSource.Sms, spend.source)
            assertEquals(SmsStatus.Tracked, inbox.answered().single().status)
            // Answered once: a second answer (say, from the notification) is refused.
            assertThrows(SmsAnswerRejected::class.java) { runBlocking { inbox.dontTrack(item.id, always = false) } }
        }

    @Test
    fun undoingATrackedSpendRemovesItAndTheItemWaitsAgain() =
        runBlocking<Unit> {
            val item = record(sms("a"))
            inbox.track(item.id, "Spend", BucketKind.Spend, null)
            inbox.undo(item.id)
            assertTrue(spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).isEmpty())
            assertEquals(SmsStatus.Pending, inbox.waiting().single().status)
        }

    @Test
    fun deletingTheSpendOnHomeMarksItsSmsNotTracked() =
        runBlocking<Unit> {
            val item = record(sms("a"))
            val spendId = inbox.track(item.id, "Spend", BucketKind.Spend, null)
            inbox.spendDeleted(spendId)
            spends.delete(spendId)
            assertEquals(SmsStatus.Ignored, inbox.answered().single().status)
        }

    @Test
    fun alwaysIgnoreMakesLaterSmsFromThatSenderIgnored() =
        runBlocking<Unit> {
            inbox.dontTrack(record(sms("a", who = "Rahul K")).id, always = true)
            assertEquals(SmsStatus.Ignored, record(sms("b", who = "RAHUL K ")).status)
            assertEquals(listOf("rahul k"), inbox.rules().map { it.match })
            inbox.deleteRule(inbox.rules().single().id)
            assertEquals(SmsStatus.Pending, record(sms("c", who = "RAHUL K")).status)
        }

    @Test
    fun aCreditNeverEntersThePlanWithoutAChoice() =
        runBlocking<Unit> {
            val credit = record(sms("a", direction = SmsDirection.Credit, paise = 800_000, who = "RAHUL K"))
            assertEquals(SmsStatus.Pending, credit.status)
            assertThrows(SmsAnswerRejected::class.java) {
                runBlocking { inbox.track(credit.id, "Spend", BucketKind.Spend, null) }
            }
            inbox.later(credit.id)
            assertEquals(SmsStatus.Later, inbox.waiting().single().status)
            inbox.markIncome(credit.id, incomeSourceId = 1)
            val answered = inbox.answered().single()
            assertEquals(SmsStatus.Income, answered.status)
            assertEquals(1L, answered.incomeSourceId)
            assertTrue(spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).isEmpty())
        }

    @Test
    fun aFailedPaymentCancelsADebitTheUserHasNotAnswered() =
        runBlocking<Unit> {
            val debit = record(sms("a"))
            val failed = record(sms("b", kind = SmsKind.Failed, at = evening + hour))
            assertEquals(SmsStatus.Cancelled, failed.status)
            assertTrue(inbox.waiting().isEmpty())
            assertEquals(0, inbox.pendingCount())
            assertTrue(inbox.answered().none { it.id == debit.id })
        }

    @Test
    fun aReversalOfATrackedSpendWaitsAndRemovesTheSpendOnlyWhenApplied() =
        runBlocking<Unit> {
            val debit = record(sms("a"))
            inbox.track(debit.id, "Spend", BucketKind.Spend, null)
            val reversal = record(sms("b", direction = SmsDirection.Credit, kind = SmsKind.Reversal, who = null, at = evening + hour))
            assertEquals(SmsStatus.Pending, reversal.status)
            assertEquals("Spend", reversal.spend?.bucketName)
            assertEquals(1, spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).size)

            inbox.applyMatch(reversal.id)
            assertTrue(spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).isEmpty())
            assertEquals(SmsStatus.Done, inbox.answered().single { it.id == reversal.id }.status)
        }

    @Test
    fun aRefundFindsTheSpendFromTheSameShopAndAmount() =
        runBlocking<Unit> {
            val debit = record(sms("a", who = "AMAZON", paise = 349_900))
            inbox.track(debit.id, "Spend", BucketKind.Spend, null)
            val day = 24 * hour
            val other = record(sms("b", direction = SmsDirection.Credit, kind = SmsKind.Refund, who = "FLIPKART", paise = 349_900, at = evening + 3 * day))
            assertNull(other.spend)
            val refund = record(sms("c", direction = SmsDirection.Credit, kind = SmsKind.Refund, who = "amazon", paise = 349_900, at = evening + 3 * day))
            assertEquals(debit.id, inbox.answered().single { it.status == SmsStatus.Tracked }.id)
            assertEquals("Spend", refund.spend?.bucketName)
        }

    @Test
    fun anUntrackedAccountIsIgnoredAndOwnAccountsAreKnown() =
        runBlocking<Unit> {
            record(sms("a", account = "1234"))
            record(sms("b", account = "5678"))
            assertEquals(setOf("1234", "5678"), inbox.ownAccounts())
            inbox.setAccountTracked("5678", false)
            assertEquals(SmsStatus.Ignored, record(sms("c", account = "5678")).status)
            assertEquals(listOf(true, false), inbox.accounts().map { it.tracked })
        }

    @Test
    fun anUnreadableBankSmsIsCountedAndListedAsUnsortedUntilDismissed() =
        runBlocking<Unit> {
            val row = record(sms("a", direction = null, kind = null, paise = null, who = null, account = null))
            assertEquals(1, inbox.unsortedCount())
            assertEquals(listOf(row.id), inbox.unsorted().map { it.id })
            assertTrue(inbox.waiting().isEmpty())
            inbox.dismissUnsorted(row.id)
            assertEquals(0, inbox.unsortedCount())
            assertTrue(inbox.unsorted().isEmpty())
        }

    @Test
    fun aManualOrVoiceSpendMergesWithABankSmsWithinTwoHoursWithoutDoubleCounting() =
        runBlocking<Unit> {
            val manual = Spend(amountPaise = 20_000, bucketName = "Spend", bucketKind = BucketKind.Spend, note = "tea", spentOn = LocalDate.of(2026, 12, 10))
            val spendId = spends.add(manual)
            // SMS arrives 1 hour before clock.millis() (within ±2 hours): merges automatically.
            val smsAt = clock.millis() - hour
            val merged = record(sms("merge-1", paise = 20_000, who = "CHAIWALA", at = smsAt))
            assertEquals(SmsStatus.Tracked, merged.status)
            assertEquals(spendId, merged.spendId)
            assertTrue(inbox.waiting().isEmpty())
            assertEquals(1, spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).size)

            // Undoing the SMS merge keeps the user's original manual/voice spend.
            inbox.undo(merged.id)
            assertEquals(1, spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).size)
            assertEquals(SmsStatus.Pending, inbox.waiting().single().status)

            // Explicit Cash spend does not merge with a bank SMS.
            val cashSpend = manual.copy(paymentMethod = PaymentMethod.Cash)
            val cashId = spends.add(cashSpend)
            assertNull(inbox.mergeManualSpend(cashId, cashSpend, clock.millis()))

            // Non-cash manual spend added AFTER a waiting SMS merges with it.
            val upiSpend = manual.copy(paymentMethod = PaymentMethod.Upi)
            val upiId = spends.add(upiSpend)
            val linkedSmsId = inbox.mergeManualSpend(upiId, upiSpend, smsAt + 30 * 60 * 1000L)
            assertEquals(merged.id, linkedSmsId)
            assertTrue(inbox.waiting().isEmpty())
        }

    @Test
    fun atmWithdrawalsMoveToCashWalletInsteadOfCountingAsSpent() =
        runBlocking<Unit> {
            val atm = record(sms("atm-1", paise = 200_000, who = null, at = clock.millis(), instrument = SmsInstrument.Atm))
            assertEquals(SmsStatus.Wallet, atm.status)
            assertTrue(inbox.waiting().isEmpty())
            assertTrue(spends.between(LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31)).isEmpty())

            spends.add(
                Spend(
                    amountPaise = 20_000,
                    bucketName = "Spend",
                    bucketKind = BucketKind.Spend,
                    note = "tea",
                    spentOn = LocalDate.of(2026, 12, 10),
                    paymentMethod = PaymentMethod.Cash,
                ),
            )
            val wallet = inbox.cashWallet()
            assertEquals(listOf(200_000L), wallet.deposits)
            assertEquals(listOf(20_000L), wallet.cashSpends)
            assertEquals(1, wallet.withdrawals.size)
        }

    @Test
    fun settingsRememberNotNowAndTheCatchUpMarkOnlyMovesForward() =
        runBlocking<Unit> {
            inbox.setEnabled(false)
            inbox.askAfter(LocalDate.of(2026, 12, 17))
            assertEquals(LocalDate.of(2026, 12, 17), inbox.settings().askAfter)
            inbox.markReadUpTo(500)
            inbox.markReadUpTo(100)
            assertEquals(500L, inbox.settings().readUpToEpochMs)
            inbox.setEnabled(true)
            assertNull(inbox.settings().askAfter)
        }
}
