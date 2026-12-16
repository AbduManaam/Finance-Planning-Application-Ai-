package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.ledger.BalanceScope
import app.payplan.core.data.ledger.BonusChoice
import app.payplan.core.data.ledger.Cycle
import app.payplan.core.data.ledger.CycleStart
import app.payplan.core.data.ledger.CycleState
import app.payplan.core.data.db.GoalEntity
import app.payplan.core.data.ledger.LocalCycleRepository
import app.payplan.core.data.ledger.MonthClose
import app.payplan.core.data.ledger.MonthReview
import app.payplan.core.data.ledger.NewBalanceSnapshot
import app.payplan.core.data.ledger.NewSnapshotBillItem
import app.payplan.core.data.ledger.RolloverTo
import app.payplan.core.data.ledger.SnapshotBillStatus
import app.payplan.core.data.ledger.SnapshotBillsState
import app.payplan.core.data.ledger.SnapshotGoalCommitmentState
import app.payplan.core.data.ledger.SnapshotIncomeState
import app.payplan.core.data.ledger.SnapshotSource
import app.payplan.core.data.ledger.SnapshotStatus
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.flow.first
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

    @Test
    fun previousIsTheMonthBeforeTheRunningOne() =
        runBlocking {
            assertNull(repo.previous())
            repo.start(Cycle(scheduled = day(11, 1), start = day(11, 1), end = day(11, 30)))
            assertNull(repo.previous())
            repo.start(Cycle(scheduled = day(12, 1), start = day(12, 1), end = day(12, 31)))
            assertEquals(day(11, 1), repo.previous()?.scheduled)
            assertNull(repo.previous(before = day(11, 1)))
        }

    @Test
    fun aMonthClosesOnceAndConfirmedSaveRolloverReachesTheGoalOnce() =
        runBlocking {
            val nov = (repo.start(Cycle(scheduled = day(11, 1), start = day(11, 1), end = day(11, 30))) as CycleStart.Started).cycle
            val goalId =
                db.goalDao().upsert(
                    GoalEntity(preset = null, name = "Manali trip", targetPaise = 4_000_000, savedPaise = 0, targetYearMonth = null, priority = 1),
                )
            val review =
                MonthReview(
                    cycleId = nov.id,
                    unspentPaise = 31_000,
                    rolloverTo = RolloverTo.Save,
                    toSavePaise = 31_000,
                    toNextSpendPaise = 0,
                    goalId = goalId,
                    rolloverConfirmed = true,
                )
            assertTrue(repo.close(review) is MonthClose.Closed)
            assertTrue(repo.close(review) is MonthClose.AlreadyClosed)
            assertEquals(31_000L, db.goalDao().observeAll().first().single().savedPaise)
            assertEquals(RolloverTo.Save, repo.review(nov.id)?.rolloverTo)
            assertEquals(true, repo.review(nov.id)?.rolloverConfirmed)
            val entries = db.goalContributionDao().forGoal(goalId, 10)
            assertEquals(1, entries.size)
            assertEquals("rollover", entries.single().type)
            assertEquals(31_000L, entries.single().deltaPaise)
        }

    @Test
    fun unconfirmedSaveRolloverClosesWithoutMutatingGoalBalance() =
        runBlocking {
            val nov = (repo.start(Cycle(scheduled = day(11, 1), start = day(11, 1), end = day(11, 30))) as CycleStart.Started).cycle
            val goalId =
                db.goalDao().upsert(
                    GoalEntity(preset = null, name = "Manali trip", targetPaise = 4_000_000, savedPaise = 0, targetYearMonth = null, priority = 1),
                )
            val review =
                MonthReview(
                    cycleId = nov.id,
                    unspentPaise = 31_000,
                    rolloverTo = RolloverTo.Save,
                    toSavePaise = 31_000,
                    toNextSpendPaise = 0,
                    goalId = goalId,
                    rolloverConfirmed = false,
                )
            assertTrue(repo.close(review) is MonthClose.Closed)
            assertEquals(0L, db.goalDao().observeAll().first().single().savedPaise)
            assertEquals(false, repo.review(nov.id)?.rolloverConfirmed)
            assertNull(repo.review(nov.id)?.goalId)
            assertEquals(0, db.goalContributionDao().countForGoal(goalId))
        }

    @Test
    fun cycleStoresActualSalaryAdjustmentWithoutChangingInputs() =
        runBlocking {
            val started =
                repo.start(
                    Cycle(
                        scheduled = day(12, 1),
                        start = day(12, 1),
                        end = day(12, 31),
                        actualIncomePaise = 3_800_000L,
                    ),
                ) as CycleStart.Started
            assertEquals(3_800_000L, repo.current()?.actualIncomePaise)
            assertNull(repo.current()?.bonusChoice)
            assertEquals(false, repo.current()?.coverShortfallFromSavings)

            val updated =
                repo.updateIncome(
                    id = started.cycle.id,
                    actualIncomePaise = 5_000_000L,
                    bonusChoice = BonusChoice.Goals,
                    coverShortfallFromSavings = false,
                )
            assertEquals(5_000_000L, updated?.actualIncomePaise)
            assertEquals(BonusChoice.Goals, updated?.bonusChoice)
            assertEquals(5_000_000L, repo.current()?.actualIncomePaise)
        }

    @Test
    fun balanceSnapshotLifecycleSaveClearExpireAndMarkBillPaid() =
        runBlocking {
            val dec = (repo.start(Cycle(scheduled = day(12, 1), start = day(12, 1), end = day(12, 31))) as CycleStart.Started).cycle
            assertNull(repo.currentSnapshot())

            val saved =
                repo.saveSnapshot(
                    NewBalanceSnapshot(
                        cycleId = dec.id,
                        scope = BalanceScope.BankPlusCash,
                        reportedBalancePaise = 1_500_000L,
                        incomeState = SnapshotIncomeState.Received,
                        billsState = SnapshotBillsState.SomeUnpaid,
                        unpaidBillsIncludedPaise = 250_000L,
                        periodicReservesIncludedPaise = 0L,
                        savedInScopePaise = 0L,
                        cycleGoalCommitmentState = SnapshotGoalCommitmentState.Included,
                        plannedGoalCommitmentPaise = 500_000L,
                        source = SnapshotSource.Checkin,
                        billItems =
                            listOf(
                                NewSnapshotBillItem(
                                    nameSnapshot = "Power bill",
                                    dueAmountPaise = 250_000L,
                                    status = SnapshotBillStatus.UnpaidIncluded,
                                ),
                            ),
                    ),
                )
            assertEquals(SnapshotStatus.Active, saved.status)
            assertEquals(CycleState.ActiveFunded, repo.current()?.cycleState)
            val afterBill = repo.markSnapshotBillPaid(saved.billItems.single().id, settledSpendId = 7L)
            assertEquals(0L, afterBill?.unpaidBillsIncludedPaise)
            assertEquals(SnapshotBillStatus.PaidAfterSnapshot, afterBill?.billItems?.single()?.status)

            // Confirmed ₹0 supersedes without deleting history, and clearActiveSnapshot restores Estimated mode.
            val zeroSnap =
                repo.saveSnapshot(
                    NewBalanceSnapshot(
                        cycleId = dec.id,
                        reportedBalancePaise = 0L,
                        source = SnapshotSource.Refresh,
                    ),
                )
            assertEquals(saved.id, zeroSnap.supersedesSnapshotId)
            assertEquals(0L, repo.currentSnapshot()?.reportedBalancePaise)
            assertTrue(repo.clearActiveSnapshot())
            assertNull(repo.currentSnapshot())
            assertEquals(CycleState.ActiveEstimated, repo.current()?.cycleState)
            assertEquals(2, repo.snapshots(10).size)
        }
}
