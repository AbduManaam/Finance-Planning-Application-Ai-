package app.payplan.app.ui.plan

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CustomRuleTest {
    @Test
    fun preservesBasisPointsAndZeroShares() {
        assertEquals(listOf(0, 1234, 8766), customRule("0", "12.34", "87.66")?.buckets?.map { it.bp })
    }

    @Test
    fun rejectsInvalidSharesBeforePreview() {
        listOf("", "-5", "1.001", "NaN", "75").forEach {
            assertNull(customRule(it, "15", "15"))
        }
    }
}
