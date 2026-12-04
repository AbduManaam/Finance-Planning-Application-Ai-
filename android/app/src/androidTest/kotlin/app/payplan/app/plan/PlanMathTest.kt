package app.payplan.app.plan

import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.Occupation
import app.payplan.engine.bridge.EngineKindTotals
import app.payplan.engine.bridge.PayPlanEngine
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The plan screen's numbers against the real Go engine, on Arjun's fixture
 * (CLAUDE.md): salary ₹45,000, fixed costs ₹18,000, ₹27,000 to plan.
 */
@RunWith(AndroidJUnit4::class)
class PlanMathTest {
    private val math = EnginePlanMath(PayPlanEngine())

    private val salary =
        IncomeSource(
            id = 1,
            type = IncomeType.Salary,
            name = "Salary",
            amountPaise = 4_500_000,
            frequency = IncomeFrequency.Monthly,
            payDay = 1,
            paysFixedCosts = true,
        )

    private val fixed =
        listOf(
            FixedCost(1, FixedCostPreset.Rent, "Rent", 1_200_000, 5),
            FixedCost(2, FixedCostPreset.Emi, "EMI", 400_000, 10),
            FixedCost(3, FixedCostPreset.Bills, "Bills", 200_000, 15),
        )

    private fun arjun(
        occupation: Occupation? = Occupation.Salaried,
        days: Int = 30,
    ) = runBlocking { math.rules(listOf(salary), fixed, occupation, days) }

    @Test
    fun theToPlanAmountComesFromTheEngine() {
        val choices = (arjun() as PlanMathResult.Ok).choices
        assertEquals(4_500_000L, choices.incomePaise)
        assertEquals(1_800_000L, choices.monthlyFixedPaise)
        assertEquals(2_700_000L, choices.toPlanPaise)
    }

    @Test
    fun sevenFiveFifteenTenShowsArjunsOwnAmounts() {
        // FR-20 acceptance: ₹20,250 / ₹4,050 / ₹2,700 and ₹675 a day.
        val r75 = (arjun() as PlanMathResult.Ok).choices.options.single { it.id == "r75" }
        assertEquals(EngineKindTotals(2_025_000, 405_000, 270_000), r75.totals)
        assertEquals(2_025_000L, r75.spend.monthPaise)
        assertEquals(472_500L, r75.spend.weekPaise)
        assertEquals(67_500L, r75.spend.dayPaise)
    }

    @Test
    fun everyStandardRuleIsOfferedWithItsShares() {
        // FR-19: the five percentage rules; Zero-based is its own card.
        val options = (arjun() as PlanMathResult.Ok).choices.options
        assertEquals(listOf("r50", "r75", "r80", "jars", "custom", "custom"), options.map { it.id })
        assertEquals("each card has its own key", options.size, options.map { it.key }.distinct().size)
        options.forEach { option ->
            assertEquals(option.id, 10_000, option.shares.sum())
            val sum = option.totals.spendPaise + option.totals.investPaise + option.totals.savePaise
            assertEquals("FR-24: no rupee lost in ${option.id}", 2_700_000L, sum)
        }
    }

    @Test
    fun theRecommendedRuleFollowsTheOccupation() {
        // FR-21, confirmed 2026-11-30: salaried → 75·15·10, family → 50·30·20.
        val salaried = (arjun() as PlanMathResult.Ok).choices.options
        assertEquals(listOf("r75"), salaried.filter { it.recommended }.map { it.id })
        val family = (arjun(Occupation.Family) as PlanMathResult.Ok).choices
        val badge = family.options.filter { it.recommended }
        assertEquals(listOf("r50"), badge.map { it.id })
        assertFalse(family.zeroBasedRecommended)
    }

    @Test
    fun irregularIncomeIsRecommendedZeroBasedAndPlannedFromItsMinimum() {
        val freelance =
            IncomeSource(
                id = 2,
                type = IncomeType.Freelance,
                name = "Freelance",
                amountPaise = 2_000_000,
                frequency = IncomeFrequency.Irregular,
                minimumPaise = 500_000,
            )
        val choices =
            (
                runBlocking {
                    math.rules(listOf(freelance), emptyList(), Occupation.Freelancer, 30)
                } as PlanMathResult.Ok
            ).choices

        // Q-J: only money that surely comes is planned.
        assertEquals(500_000L, choices.incomePaise)
        assertTrue("FR-21: irregular income is recommended Zero-based", choices.zeroBasedRecommended)
        assertTrue("no percentage rule wears the badge", choices.options.none { it.recommended })
    }

    @Test
    fun fixedCostsAboveTheIncomeAreAShortfallNotAnError() {
        // FR-40: the screen says how much is missing.
        val small = salary.copy(amountPaise = 1_500_000)
        val result = runBlocking { math.rules(listOf(small), fixed, Occupation.Salaried, 30) }
        assertEquals(PlanMathResult.Shortfall(300_000), result)
    }

    @Test
    fun withoutIncomeThereIsNothingToPlan() {
        assertEquals(
            PlanMathResult.NoIncome,
            runBlocking { math.rules(emptyList(), fixed, Occupation.Salaried, 30) },
        )
    }

    @Test
    fun aDecemberCycleSpreadsOverThirtyOneDays() {
        // CLAUDE.md: 75·15·10 over 31 days is ₹653 a day.
        val december = (arjun(days = 31) as PlanMathResult.Ok).choices
        val r75 = december.options.single { it.id == "r75" }
        assertEquals(65_300L, r75.spend.dayPaise)
    }

    @Test
    fun theStoredSplitIsWhatTheEngineWasAsked() {
        // FR-24: a plan version keeps these bytes, so the engine can be asked again.
        val options = (arjun() as PlanMathResult.Ok).choices.options
        val r75 = options.single { it.id == "r75" }
        assertTrue(r75.splitJson, r75.splitJson.contains(""""id":"r75""""))
        assertTrue(r75.splitJson, r75.splitJson.contains(""""bp":7500"""))
    }
}
