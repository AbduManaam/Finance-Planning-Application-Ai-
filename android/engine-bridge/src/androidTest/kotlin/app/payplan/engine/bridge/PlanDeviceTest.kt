package app.payplan.engine.bridge

import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * The real Go engine on a device: the Arjun plan fixtures (CLAUDE.md) through
 * the typed plan calls, so the app and the engine cannot drift apart.
 */
@RunWith(AndroidJUnit4::class)
class PlanDeviceTest {
    private val engine = PayPlanEngine()

    private fun rule(id: String) = engine.standardRules()!!.first { it.id == id }

    @Test
    fun theSixStandardRulesAreOfferedAndEachTotalsOneHundredPercent() {
        val rules = engine.standardRules()
        assertNotNull(rules)
        // FR-19: six rules, in display order.
        assertEquals(listOf("r50", "r75", "r80", "jars", "custom", "custom"), rules!!.map { it.id })
        rules.forEach { r -> assertEquals(r.id, 10_000, r.buckets.sumOf { it.bp }) }
    }

    @Test
    fun seventyFiveFifteenTenOnArjunsToPlan() {
        // FR-20 acceptance: ₹27,000 → ₹20,250 / ₹4,050 / ₹2,700, ₹675 a day.
        val plan = (engine.split(2_700_000, rule("r75")) as SplitResult.Ok).plan
        assertEquals(EngineKindTotals(2_025_000, 405_000, 270_000), plan.totals)
        assertEquals(EnginePeriod(2_025_000, 472_500, 67_500), engine.periods(plan.totals.spendPaise, 30))
    }

    @Test
    fun fiftyThirtyTwentyAndSixJarsOnArjunsToPlan() {
        val fifty = (engine.split(2_700_000, rule("r50")) as SplitResult.Ok).plan
        assertEquals(EngineKindTotals(spendPaise = 2_160_000, investPaise = 0, savePaise = 540_000), fifty.totals)
        assertEquals(listOf(1_350_000L, 810_000L, 540_000L), fifty.buckets.map { it.amountPaise })

        // 6 Jars: ₹14,850 · ₹2,700 ×4 · ₹1,350.
        val jars = (engine.split(2_700_000, rule("jars")) as SplitResult.Ok).plan
        assertEquals(
            listOf(1_485_000L, 270_000L, 270_000L, 270_000L, 270_000L, 135_000L),
            jars.buckets.map { it.amountPaise },
        )
    }

    @Test
    fun everySplitKeepsEveryRupee() {
        // FR-24: no rupee lost, whatever the rule or the amount.
        for (rule in engine.standardRules()!!) {
            for (toPlan in listOf(2_700_000L, 1L, 333_333L, 99_999_999L)) {
                val plan = (engine.split(toPlan, rule) as SplitResult.Ok).plan
                val sum = plan.totals.spendPaise + plan.totals.investPaise + plan.totals.savePaise
                assertEquals("${rule.id} on $toPlan", toPlan, sum)
            }
        }
    }

    @Test
    fun aSplitThatDoesNotTotalOneHundredPercentIsRefused() {
        // FR-22 acceptance: 80·15·10 = 105% shows an error, not a plan.
        val tooMuch =
            EngineRule(
                id = "custom",
                buckets =
                    listOf(
                        EngineBucketSpec("Spend", BucketKind.Spend, 8_000),
                        EngineBucketSpec("Invest", BucketKind.Invest, 1_500),
                        EngineBucketSpec("Save", BucketKind.Save, 1_000),
                    ),
            )
        assertEquals(SplitResult.NotHundredPercent, engine.split(2_700_000, tooMuch))
    }

    @Test
    fun zeroBasedNeedsEveryRupeeToHaveAJob() {
        // FR-23 acceptance: Arjun's freelance ₹5,000 — Save only at ₹0 left.
        val jobs =
            listOf(
                EngineJob("Course", BucketKind.Spend, 200_000),
                EngineJob("Emergency", BucketKind.Save, 200_000),
                EngineJob("Eating out", BucketKind.Spend, 100_000),
            )
        val plan = (engine.zeroBased(500_000, jobs) as ZeroBasedResult.Ok).plan
        assertEquals(EngineKindTotals(spendPaise = 300_000, investPaise = 0, savePaise = 200_000), plan.totals)

        assertEquals(ZeroBasedResult.Unassigned(100_000), engine.zeroBased(500_000, jobs.dropLast(1)))
        val over = jobs + EngineJob("Extra", BucketKind.Spend, 50_000)
        assertEquals(ZeroBasedResult.Unassigned(-50_000), engine.zeroBased(500_000, over))
    }

    @Test
    fun recommendMatchesTheOccupation() {
        // FR-21: irregular income → zero-based; a first job → 75·15·10.
        assertEquals("zero", engine.recommend("first_job", irregular = true))
        assertEquals("r75", engine.recommend("first_job", irregular = false))
        assertEquals("r75", engine.recommend("salaried", irregular = false))
        assertEquals("r80", engine.recommend("student", irregular = false))
        assertEquals("r80", engine.recommend("retired", irregular = false))
        assertEquals("r50", engine.recommend("family", irregular = false))
    }

    @Test
    fun periodsRefusesACycleWithNoDays() {
        assertTrue(engine.periods(2_025_000, 0) == null)
    }
}
