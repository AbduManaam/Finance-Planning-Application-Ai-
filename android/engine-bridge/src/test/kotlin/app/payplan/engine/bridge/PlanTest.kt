package app.payplan.engine.bridge

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The typed plan calls, against the golden envelopes in engine/mobile/testdata. */
class PlanTest {
    private val rule75 =
        EngineRule(
            id = "r75",
            buckets =
                listOf(
                    EngineBucketSpec("Spend", BucketKind.Spend, 7_500),
                    EngineBucketSpec("Invest", BucketKind.Invest, 1_500),
                    EngineBucketSpec("Save", BucketKind.Save, 1_000),
                ),
        )

    @Test
    fun splitSendsTheGoldenRequestAndReadsTheBuckets() {
        var sent = ""
        val engine =
            PayPlanEngine { method, request ->
                assertEquals("split", method)
                sent = request
                """
                {"result":{"buckets":[
                  {"name":"Spend","kind":"spend","amount":2025000},
                  {"name":"Invest","kind":"invest","amount":405000},
                  {"name":"Save","kind":"save","amount":270000}],
                 "totals":{"spend":2025000,"invest":405000,"save":270000}}}
                """.trimIndent()
            }

        // Arjun, 75·15·10 on ₹27,000 → ₹20,250 / ₹4,050 / ₹2,700 (CLAUDE.md).
        val result = engine.split(2_700_000, rule75)

        assertEquals(
            SplitResult.Ok(
                EnginePlan(
                    buckets =
                        listOf(
                            EngineAllocation("Spend", BucketKind.Spend, 2_025_000),
                            EngineAllocation("Invest", BucketKind.Invest, 405_000),
                            EngineAllocation("Save", BucketKind.Save, 270_000),
                        ),
                    totals = EngineKindTotals(spendPaise = 2_025_000, investPaise = 405_000, savePaise = 270_000),
                ),
            ),
            result,
        )
        val json = Json.parseToJsonElement(sent).jsonObject
        assertEquals(2_700_000L, json["toPlan"]!!.jsonPrimitive.long)
        val spend = json["rule"]!!.jsonObject["buckets"]!!.jsonArray[0].jsonObject
        assertEquals("spend", spend["kind"]!!.jsonPrimitive.content)
        assertEquals(7_500L, spend["bp"]!!.jsonPrimitive.long)
    }

    @Test
    fun aSplitOverOneHundredPercentIsItsOwnAnswer() {
        // FR-22: the screen must say "these add up to 105%", not "engine error".
        val engine =
            PayPlanEngine { _, _ ->
                """{"error":{"code":"split_total","message":"engine: split parts must total 100% (got 105.00%)"}}"""
            }
        assertEquals(SplitResult.NotHundredPercent, engine.split(2_700_000, rule75))
    }

    @Test
    fun zeroBasedReadsTheBucketsWhenEveryRupeeHasAJob() {
        // Arjun's freelance ₹5,000: Course ₹2,000 · Emergency ₹2,000 · Eating out ₹1,000.
        val engine =
            PayPlanEngine { method, _ ->
                assertEquals("zeroBased", method)
                """
                {"result":{"buckets":[
                  {"name":"Course","kind":"spend","amount":200000},
                  {"name":"Emergency","kind":"save","amount":200000},
                  {"name":"Eating out","kind":"spend","amount":100000}],
                 "totals":{"spend":300000,"invest":0,"save":200000}}}
                """.trimIndent()
            }

        val result =
            engine.zeroBased(
                500_000,
                listOf(
                    EngineJob("Course", BucketKind.Spend, 200_000),
                    EngineJob("Emergency", BucketKind.Save, 200_000),
                    EngineJob("Eating out", BucketKind.Spend, 100_000),
                ),
            )

        val plan = (result as ZeroBasedResult.Ok).plan
        assertEquals(200_000L, plan.totals.savePaise)
        assertEquals(listOf("Course", "Emergency", "Eating out"), plan.buckets.map { it.name })
    }

    @Test
    fun moneyWithoutAJobComesBackAsTheAmountLeft() {
        // FR-23: Save stays disabled and the screen shows ₹1,000 still to give a job.
        val engine =
            PayPlanEngine { _, _ ->
                """{"error":{"code":"unassigned","message":"left 100000 paise","left":100000}}"""
            }
        assertEquals(
            ZeroBasedResult.Unassigned(100_000),
            engine.zeroBased(500_000, listOf(EngineJob("Course", BucketKind.Spend, 400_000))),
        )
    }

    @Test
    fun periodsReadsMonthWeekAndDay() {
        val engine =
            PayPlanEngine { method, request ->
                assertEquals("periods", method)
                assertTrue(request.contains("\"days\":30"))
                """{"result":{"month":2025000,"week":472500,"day":67500}}"""
            }
        assertEquals(EnginePeriod(2_025_000, 472_500, 67_500), engine.periods(2_025_000, 30))
    }

    @Test
    fun recommendReadsTheRuleId() {
        val engine = PayPlanEngine { _, _ -> """{"result":{"rule":"r75"}}""" }
        assertEquals("r75", engine.recommend("first_job", irregular = false))
    }

    @Test
    fun anEngineRefusalLeavesNoRuleRecommended() {
        // FR-21: the badge disappears; every rule is still offered.
        val engine = PayPlanEngine { _, _ -> """{"error":{"code":"invalid","message":"unknown occupation"}}""" }
        assertNull(engine.recommend("astronaut", irregular = false))
    }

    @Test
    fun standardRulesReadsEveryRuleAndItsParts() {
        val engine =
            PayPlanEngine { _, _ ->
                """
                {"result":[
                  {"id":"r75","buckets":[{"name":"Spend","kind":"spend","bp":7500},
                                         {"name":"Invest","kind":"invest","bp":1500},
                                         {"name":"Save","kind":"save","bp":1000}]},
                  {"id":"r80","buckets":[{"name":"Spend","kind":"spend","bp":8000},
                                         {"name":"Save","kind":"save","bp":2000}]}]}
                """.trimIndent()
            }

        val rules = engine.standardRules()

        assertEquals(listOf("r75", "r80"), rules?.map { it.id })
        val save = rules!!.first().buckets.last()
        assertEquals(BucketKind.Save, save.kind)
        assertEquals(1_000, save.bp)
    }

    @Test
    fun aMalformedAnswerIsNullNotACrash() {
        val engine = PayPlanEngine { _, _ -> """{"result":{"rule":42}}""" }
        assertNull(engine.recommend("first_job", irregular = false))
    }
}
