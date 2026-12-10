package app.payplan.mobile.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class RupeeTextTest {
    @Test
    fun `amounts use indian grouping and show paise only when there are any`() {
        assertEquals("₹0", RupeeText.of(0))
        assertEquals("₹0.05", RupeeText.of(5))
        assertEquals("₹450", RupeeText.of(45_000))
        assertEquals("₹1,234.50", RupeeText.of(123_450))
        assertEquals("₹45,000", RupeeText.of(4_500_000))
        assertEquals("₹1,23,456", RupeeText.of(12_345_600))
        assertEquals("₹10,00,00,000", RupeeText.of(10_000_000_000))
    }

    @Test
    fun `negative amounts are a bug`() {
        assertThrows(IllegalArgumentException::class.java) { RupeeText.of(-1) }
    }
}
