package app.payplan.engine.bridge

import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PayPlanEngineTest {
    private fun engineReturning(raw: String) = PayPlanEngine { _, _ -> raw }

    @Test
    fun okEnvelopeReturnsResult() {
        val r = engineReturning("""{"result":{"daily":67500}}""").call("dailySafe", buildJsonObject { })
        assertTrue(r is EngineResult.Ok)
        assertEquals(
            67_500L,
            (r as EngineResult.Ok)
                .result.jsonObject["daily"]!!
                .jsonPrimitive.long,
        )
    }

    @Test
    fun shortfallErrorCarriesAmount() {
        val r =
            engineReturning(
                """{"error":{"code":"shortfall","message":"income below fixed","shortfall":300000}}""",
            ).call("toPlan", buildJsonObject { })
        assertEquals(EngineResult.Err("shortfall", "income below fixed", shortfall = 300_000L), r)
    }

    @Test
    fun unassignedErrorCarriesLeft() {
        val r =
            engineReturning(
                """{"error":{"code":"unassigned","message":"m","left":100000}}""",
            ).call(
                "zeroBased",
                buildJsonObject {
                },
            )
        r as EngineResult.Err
        assertEquals(100_000L, r.left)
        assertNull(r.shortfall)
    }

    @Test
    fun malformedResponsesBecomeInternalErrors() {
        for (raw in listOf("", "not json", "[]", "{}", """{"error":"x"}""")) {
            val r = engineReturning(raw).call("split", buildJsonObject { })
            assertTrue("$raw -> $r", r is EngineResult.Err && r.code == "internal")
        }
    }

    @Test
    fun requestIsPassedThroughAsJson() {
        var seen = ""
        PayPlanEngine { method, request ->
            seen = "$method $request"
            """{"result":{}}"""
        }.call("periods", buildJsonObject { put("amount", JsonPrimitive(2_025_000L)) })
        assertEquals("""periods {"amount":2025000}""", seen)
    }

    @Test
    fun contractMismatchFailsFast() {
        PayPlanEngine.checkContract(actual = PayPlanEngine.EXPECTED_CONTRACT_VERSION)
        val thrown = runCatching { PayPlanEngine.checkContract(actual = 2L) }.exceptionOrNull()
        assertTrue(thrown is EngineContractMismatch)
    }
}
