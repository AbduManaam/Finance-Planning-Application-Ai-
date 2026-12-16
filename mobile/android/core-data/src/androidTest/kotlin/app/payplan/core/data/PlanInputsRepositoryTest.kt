package app.payplan.core.data

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.db.PayPlanDatabase
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.GoalContributionType
import app.payplan.core.data.plan.GoalDeleteOutcome
import app.payplan.core.data.plan.GoalLedgerProblem
import app.payplan.core.data.plan.GoalLedgerResult
import app.payplan.core.data.plan.GoalPreset
import app.payplan.core.data.plan.GoalSaveOutcome
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.LocalPlanInputsRepository
import app.payplan.core.data.security.DatabaseKeyProvider
import app.payplan.core.data.security.KeystoreKeyWrapper
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.io.File
import java.security.KeyStore

/** M3 inputs on the encrypted database (FR-7–15). */
@RunWith(AndroidJUnit4::class)
class PlanInputsRepositoryTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val dbName = "test-plan-inputs.db"
    private val alias = "payplan_test_plan_kek"
    private val keyFile get() = File(context.noBackupFilesDir, "$dbName.key")
    private lateinit var db: PayPlanDatabase
    private lateinit var repo: LocalPlanInputsRepository

    private val salary =
        IncomeSource(
            type = IncomeType.Salary,
            name = "Salary",
            amountPaise = 4_500_000,
            frequency = IncomeFrequency.Monthly,
            payDay = 7,
            paysFixedCosts = true,
        )

    @Before
    fun setUp() {
        context.deleteDatabase(dbName)
        keyFile.delete()
        db = PayPlanDatabase.open(context, dbName, DatabaseKeyProvider(keyFile, KeystoreKeyWrapper(alias)))
        repo = LocalPlanInputsRepository { db }
    }

    @After
    fun tearDown() {
        db.close()
        context.deleteDatabase(dbName)
        keyFile.delete()
        KeyStore.getInstance("AndroidKeyStore").apply { load(null) }.deleteEntry(alias)
    }

    @Test
    fun anIncomeSavesAndReadsBack() =
        runBlocking {
            val id = repo.saveIncome(salary)
            assertEquals(listOf(salary.copy(id = id)), repo.incomes().first())
        }

    @Test
    fun irregularIncomeGetsTheDefaultMinimum() =
        runBlocking {
            repo.saveIncome(
                IncomeSource(
                    type = IncomeType.Freelance,
                    name = "Freelance",
                    amountPaise = 800_000,
                    frequency = IncomeFrequency.Irregular,
                ),
            )
            assertEquals(
                50_000L,
                repo
                    .incomes()
                    .first()
                    .single()
                    .minimumPaise,
            )
        }

    @Test
    fun onlyOneIncomePaysTheFixedCosts() =
        runBlocking {
            val first = repo.saveIncome(salary)
            val second = repo.saveIncome(salary.copy(name = "Rent from flat", type = IncomeType.Rent))
            val payers =
                repo
                    .incomes()
                    .first()
                    .filter { it.paysFixedCosts }
                    .map { it.id }
            assertEquals("the newest payer replaces the old one", listOf(second), payers)
            assertEquals(2, repo.incomes().first().size)
            assertEquals(listOf(first, second), repo.incomes().first().map { it.id })
        }

    @Test
    fun deletingTheIncomeKeepsItsFixedCostsUnassigned() =
        runBlocking {
            val salaryId = repo.saveIncome(salary)
            repo.saveFixedCost(
                FixedCost(
                    preset = FixedCostPreset.Rent,
                    name = "Rent",
                    amountPaise = 1_200_000,
                    dueDay = 5,
                    paidFromIncomeId = salaryId,
                ),
            )
            repo.deleteIncome(salaryId)
            val rent = repo.fixedCosts().first().single()
            assertEquals("Rent", rent.name)
            assertNull(rent.paidFromIncomeId)
        }

    @Test
    fun newGoalsGoLastInPriorityOrder() =
        runBlocking {
            repo.saveGoal(Goal(preset = GoalPreset.EmergencyFund, name = "Emergency fund", targetPaise = 5_400_000))
            repo.saveGoal(
                Goal(preset = GoalPreset.Trip, name = "Manali", targetPaise = 4_000_000, targetYearMonth = 202706),
            )
            val goals = repo.goals().first()
            assertEquals(listOf("Emergency fund", "Manali"), goals.map { it.name })
            assertEquals(listOf(1, 2), goals.map { it.priority })
        }

    @Test
    fun updatingAGoalKeepsItsPlaceAndPreservesSavedBalance() =
        runBlocking {
            val id = repo.saveGoal(Goal(preset = GoalPreset.Trip, name = "Manali", targetPaise = 4_000_000, savedPaise = 250_000))
            repo.saveGoal(Goal(preset = GoalPreset.Bike, name = "Bike", targetPaise = 9_000_000))
            val manali = repo.goals().first().first { it.id == id }
            // Attempting to change savedPaise through a goal metadata edit preserves ledger balance.
            repo.saveGoal(manali.copy(name = "Manali trip", savedPaise = 900_000))
            assertEquals(
                listOf("Manali trip" to 250_000L, "Bike" to 0L),
                repo.goals().first().map { it.name to it.savedPaise },
            )
        }

    @Test
    fun goalLedgerSupportsRecordingWithdrawalsDeduplicationReversalsArchivalAndConcurrency() =
        runBlocking {
            val goalId =
                repo.saveGoal(
                    Goal(preset = GoalPreset.EmergencyFund, name = "Emergency", targetPaise = 500_000, savedPaise = 250_000),
                )
            val unusedId = repo.saveGoal(Goal(preset = GoalPreset.Trip, name = "Unused", targetPaise = 100_000))

            // Record +1,000 -> 3,500
            val rec =
                repo.recordGoalSaving(goalId, 100_000L, note = "Bonus", idempotencyKey = "save-1")
                    as GoalLedgerResult.Recorded
            assertEquals(350_000L, rec.goal.savedPaise)

            // Duplicate tap/replay does not alter total
            val dup =
                repo.recordGoalSaving(goalId, 100_000L, note = "Bonus", idempotencyKey = "save-1")
                    as GoalLedgerResult.Duplicate
            assertEquals(350_000L, dup.goal.savedPaise)

            // Withdraw 500 -> 3,000; insufficient rejected
            val wd = repo.recordGoalWithdrawal(goalId, 50_000L, idempotencyKey = "wd-1") as GoalLedgerResult.Recorded
            assertEquals(300_000L, wd.goal.savedPaise)
            val overWd = repo.recordGoalWithdrawal(goalId, 300_100L) as GoalLedgerResult.Rejected
            assertEquals(GoalLedgerProblem.InsufficientSaved, overWd.problem)

            // Excess above target and target reduction below saved rejected
            val overTarget = repo.recordGoalSaving(goalId, 250_000L) as GoalLedgerResult.Rejected
            assertEquals(GoalLedgerProblem.SavedAboveTarget, overTarget.problem)
            val cutTarget =
                repo.saveGoalChecked(
                    Goal(id = goalId, preset = GoalPreset.EmergencyFund, name = "Emergency", targetPaise = 200_000),
                ) as GoalSaveOutcome.Rejected
            assertEquals(listOf(InputProblem.SavedAboveTarget), cutTarget.problems)

            // Undo/reverse withdrawal -> 3,500, immutable audit preserved
            val rev = repo.reverseGoalContribution(wd.entry.id, note = "Re-deposited") as GoalLedgerResult.Recorded
            assertEquals(350_000L, rev.goal.savedPaise)
            assertEquals(GoalContributionType.Correction, rev.entry.type)
            val revTwice = repo.reverseGoalContribution(wd.entry.id) as GoalLedgerResult.Rejected
            assertEquals(GoalLedgerProblem.AlreadyReversed, revTwice.problem)

            // Concurrent writes do not lose updates
            val results =
                (1..5).map { idx ->
                    async { repo.recordGoalSaving(goalId, 10_000L, idempotencyKey = "conc-$idx") }
                }.awaitAll()
            assertEquals(5, results.count { it is GoalLedgerResult.Recorded })
            assertEquals(400_000L, repo.goals().first().first { it.id == goalId }.savedPaise)

            // Soft-archive vs hard-delete
            assertEquals(GoalDeleteOutcome.Archived, repo.removeGoal(goalId))
            assertEquals(GoalDeleteOutcome.Deleted, repo.removeGoal(unusedId))
            assertEquals(0, repo.goals().first().size)
            assertEquals(9, repo.goalContributions(goalId).size)
        }

    @Test
    fun aCostWhosePayerWasDeletedIsSavedUnassigned() =
        runBlocking {
            val salaryId = repo.saveIncome(salary)
            repo.deleteIncome(salaryId)
            repo.saveFixedCost(
                FixedCost(
                    preset = FixedCostPreset.Bills,
                    name = "Bills",
                    amountPaise = 200_000,
                    dueDay = 10,
                    paidFromIncomeId = salaryId,
                ),
            )
            assertNull(
                "no foreign-key failure",
                repo
                    .fixedCosts()
                    .first()
                    .single()
                    .paidFromIncomeId,
            )
        }

    @Test
    fun anUpdateWithoutAPriorityKeepsTheGoalsPlace() =
        runBlocking {
            val first =
                repo.saveGoal(
                    Goal(preset = GoalPreset.EmergencyFund, name = "Emergency fund", targetPaise = 5_400_000),
                )
            repo.saveGoal(Goal(preset = GoalPreset.Trip, name = "Manali", targetPaise = 4_000_000))
            // An edit screen that builds a fresh Goal (priority 0) for an existing id.
            repo.saveGoal(
                Goal(id = first, preset = GoalPreset.EmergencyFund, name = "Emergency fund", targetPaise = 6_000_000),
            )
            assertEquals(listOf("Emergency fund", "Manali"), repo.goals().first().map { it.name })
        }

    @Test
    fun goalOrderIsStoredAndKeptByLaterEdits() =
        runBlocking {
            val manali = repo.saveGoal(Goal(preset = GoalPreset.Trip, name = "Manali", targetPaise = 4_000_000))
            val fund =
                repo.saveGoal(
                    Goal(preset = GoalPreset.EmergencyFund, name = "Emergency fund", targetPaise = 5_400_000),
                )
            repo.setGoalOrder(listOf(fund, manali))
            repo.saveGoal(Goal(id = manali, preset = GoalPreset.Trip, name = "Manali", targetPaise = 4_500_000))
            repo.saveGoal(Goal(preset = GoalPreset.Bike, name = "Bike", targetPaise = 9_000_000))
            assertEquals(listOf("Emergency fund", "Manali", "Bike"), repo.goals().first().map { it.name })
        }

    @Test
    fun aPartialOrderPutsTheOthersAfterInTheirOrder() =
        runBlocking {
            val a = repo.saveGoal(Goal(preset = null, name = "A", targetPaise = 100_000))
            val b = repo.saveGoal(Goal(preset = null, name = "B", targetPaise = 100_000))
            val c = repo.saveGoal(Goal(preset = null, name = "C", targetPaise = 100_000))
            repo.setGoalOrder(listOf(c, b))
            assertEquals(listOf("C", "B", "A"), repo.goals().first().map { it.name })
            assertEquals(listOf(1, 2, 3), repo.goals().first().map { it.priority })
            assertEquals(listOf(c, b, a), repo.goals().first().map { it.id })
        }

    @Test
    fun aGoalSavedFirstGoesFirst() =
        runBlocking {
            repo.saveGoal(Goal(preset = GoalPreset.Trip, name = "Manali", targetPaise = 4_000_000))
            repo.saveGoalFirst(
                Goal(preset = GoalPreset.EmergencyFund, name = "Emergency fund", targetPaise = 5_400_000),
            )
            assertEquals(listOf("Emergency fund", "Manali"), repo.goals().first().map { it.name })
        }

    @Test
    fun invalidInputIsRefused() {
        assertThrows(
            IllegalArgumentException::class.java,
        ) { runBlocking { repo.saveIncome(salary.copy(amountPaise = 0)) } }
    }
}
