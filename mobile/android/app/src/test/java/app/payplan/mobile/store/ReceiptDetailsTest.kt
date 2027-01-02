package app.payplan.mobile.store

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ReceiptDetailsTest {
    private val input = """{"version":1,"items":[{"name":"Milk","totalPricePaise":4500}],"taxes":[],"raw":"unsafe"}"""

    @Test fun whitelistOnly() {
        val result = JSONObject(JSONObject(input).reviewedDetails())
        assertFalse(result.has("raw"))
        assertEquals(4500, result.getJSONArray("items").getJSONObject(0).getInt("totalPricePaise"))
    }

    @Test(expected = BadRequest::class)
    fun rejectsFractions() {
        JSONObject(input.replace("4500", "4.5")).reviewedDetails()
    }
}
