package app.payplan.app.ui.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RupeesTest {
    @Test
    fun formatsWithIndianGrouping() {
        assertEquals("₹0", Rupees.format(0))
        assertEquals("₹675", Rupees.format(67_500))
        assertEquals("₹45,000", Rupees.format(4_500_000))
        assertEquals("₹1,00,000", Rupees.format(10_000_000))
        assertEquals("one crore", "₹1,00,00,000", Rupees.format(1_000_000_000))
        assertEquals("₹1,000", Rupees.format(100_000))
        assertEquals("₹12,34,567", Rupees.format(123_456_700))
        assertEquals("pairs continue above a crore", "₹99,99,99,99,999", Rupees.format(99_999_999_999L * 100))
    }

    @Test
    fun showsPaiseOnlyWhenThereAreSome() {
        assertEquals("₹123.45", Rupees.format(12_345))
        assertEquals("₹3,333.05", Rupees.format(333_305))
    }

    @Test
    fun formatsNegativeAmounts() {
        // Moves between buckets can be negative (engine replan).
        assertEquals("-₹958", Rupees.format(-95_800))
        assertEquals("-₹0.50", Rupees.format(-50))
    }

    @Test
    fun parsesWholeRupeesToPaise() {
        assertEquals(4_500_000L, Rupees.parse("45000"))
        assertEquals(4_500_000L, Rupees.parse("45,000"))
        assertEquals(0L, Rupees.parse("0"))
        assertNull(Rupees.parse(""))
    }

    @Test
    fun cleansWhatPeopleType() {
        assertEquals("7", Rupees.cleanInput("007"))
        assertEquals("0", Rupees.cleanInput("000"))
        assertEquals("45000", Rupees.cleanInput("₹ 45,000"))
        assertEquals("cut at 10 digits, never wrapped", "1234567890", Rupees.cleanInput("123456789012"))
        assertEquals("leading zeros do not use up the digits", "45000", Rupees.cleanInput("000000000045000"))
    }

    @Test
    fun inputAndFormatRoundTrip() {
        assertEquals("45000", Rupees.toInput(4_500_000))
        assertEquals(4_500_000L, Rupees.parse(Rupees.toInput(4_500_000)))
    }
}
