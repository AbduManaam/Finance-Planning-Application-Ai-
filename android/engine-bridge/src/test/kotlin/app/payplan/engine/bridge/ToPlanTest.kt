package app.payplan.engine.bridge

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Test

class ToPlanTest {
    private val arjun =
        listOf(
            EngineFixedCost("Rent", 1_200_000, 1),
            EngineFixedCost("EMI", 400_000, 1),
            EngineFixedCost("Power & phone bills", 200_000, 1),
        )

    @Test
    fun sendsTheGoldenRequestAndReadsTheResult() {
        var sent = ""
        val engine =
            PayPlanEngine { method, request ->
                assertEquals("toPlan", method)
                sent = request
                """{"result":{"emergencyFund":5400000,"monthlyFixed":1800000,"toPlan":2700000}}"""
            }

        val result = engine.toPlan(4_500_000, arjun)

        assertEquals(
            ToPlanResult.Ok(monthlyFixedPaise = 1_800_000, toPlanPaise = 2_700_000, emergencyFundPaise = 5_400_000),
            result,
        )
        val json = Json.parseToJsonElement(sent).jsonObject
        assertEquals(4_500_000L, json["income"]!!.jsonPrimitive.long)
        val rent = json["costs"]!!.jsonArray[0].jsonObject
        assertEquals("Rent", rent["name"]!!.jsonPrimitive.content)
        assertEquals(1_200_000L, rent["amount"]!!.jsonPrimitive.long)
        assertEquals(1L, rent["repeatMonths"]!!.jsonPrimitive.long)
    }

    @Test
    fun aShortfallIsTyped() {
        val engine = PayPlanEngine { _, _ -> """{"error":{"code":"shortfall","message":"x","shortfall":300000}}""" }
        assertEquals(ToPlanResult.Shortfall(300_000), engine.toPlan(1_500_000, arjun))
    }

    @Test
    fun otherErrorsAndMissingFieldsFail() {
        val bad = PayPlanEngine { _, _ -> """{"error":{"code":"bad_request","message":"repeat"}}""" }
        assertEquals(ToPlanResult.Failed("bad_request", "repeat"), bad.toPlan(1, emptyList()))
        val partial = PayPlanEngine { _, _ -> """{"result":{"toPlan":1}}""" }
        assertEquals("internal", (partial.toPlan(1, emptyList()) as ToPlanResult.Failed).code)
    }
}
