package app.payplan.mobile.receipts

import org.junit.Assert.*
import org.junit.Test

class ReceiptParserTest {
    private fun bill(date: String, total: String) = ReceiptParser.parse(
        listOf("Blue Cafe", "Tax Invoice", date, "Item Qty Rate Amount", "Dosa", "CGST 5% 6.00", "SGST 5% 6.00", "Grand Total $total")
            .mapIndexed { i, s -> Word(s, 0, i * 20, 14) } +
            listOf(Word("120.00", 110, 81, 14), Word("2", 60, 80, 14), Word("60.00", 80, 78, 14)),
    )

    @Test fun readsColumnsAndDates() {
        for (date in listOf("05/06/2026", "05-06-26", "05 Jun 2026")) {
            val result = bill(date, "132.00")
            assertEquals("2026-06-05", result.date)
            assertEquals("Blue Cafe", result.merchant)
            assertEquals(ReceiptLine("Dosa", 12000, "2", 6000), result.items.single())
            assertEquals(2, result.taxes.size)
            assertEquals(13200L, result.totalPaise)
        }
    }

    @Test fun rejectsBadDateAndInconsistentAmount() {
        val result = bill("31/02/2026", "120.00")
        assertNull(result.date)
        assertTrue(result.mismatch)
        assertNull(result.totalPaise)
    }

    private fun rows(vararg lines: String) =
        ReceiptParser.parse(lines.mapIndexed { i, s -> Word(s, 0, i * 20, 12) })

    @Test fun ambiguousAndAbsentTotalsStayEmpty() {
        val missing = rows("Cafe", "Tax invoice", "Tea 20", "Milk 10")
        assertNull(missing.totalPaise)
        val duplicate = rows("Cafe", "Tea 20", "Total 20", "Total 200")
        assertNull(duplicate.totalPaise)
        assertTrue(duplicate.mismatch)
        val preferred = rows("Cafe", "Tea 20", "Total 20", "VAT 1", "Grand Total 21")
        assertEquals(2100L, preferred.totalPaise)
    }

    @Test fun sparseAndLowConfidenceTextDoesNotSetAmounts() {
        assertNull(rows("Cafe", "Tea 20", "Total 20").totalPaise)
        assertNull(rows("Cafe", "Tax Invoice", "Tea 20", "Total �").totalPaise)
        assertEquals("unknown", rows("Coffee", "MRP 80", "Use before 05/06/2027", "Packed in India").kind)
    }

    @Test fun conflictingRateAndQuantityAreNotSuggested() {
        val item = rows("Cafe", "Item Qty Rate Amount", "Coffee 3 20 40", "Total 40").items.single()
        assertEquals("Coffee", item.name)
        assertNull(item.unitPricePaise)
        assertNull(item.quantity)
        assertEquals(4000L, item.totalPricePaise)
    }

    @Test fun extractsPartialBillsWithoutInventingATotal() {
        val header = rows("Lotus Cafe", "Tax Invoice", "Date: 10/03/2026")
        assertEquals("Lotus Cafe", header.merchant)
        assertEquals("2026-03-10", header.date)
        assertNull(header.totalPaise)
        val body = rows("Lotus Cafe", "Milk 42.00", "Coffee 21.00")
        assertEquals(2, body.items.size)
        assertNull(body.totalPaise)
    }

    @Test fun readsWrappedAndQualifiedTotals() {
        val split = rows("Cafe", "Cash Memo", "Total:", "Rs. 1,240.00")
        assertEquals(124000L, split.totalPaise)
        val subtotal = rows("Cafe", "Coffee 100.00", "Sub-Total 100.00", "CGST 2.5% 2.50", "Eat-In Total 102.50")
        assertEquals(10250L, subtotal.totalPaise)
        assertEquals(1, subtotal.items.size)
    }

    @Test fun onlySuggestsSupportedConfidentProducts() {
        assertNull(ReceiptParser.product(listOf("mouse" to 0.69f)).title)
        assertNull(ReceiptParser.product(listOf("mousetrap" to 0.99f)).title)
        val mouse = ReceiptParser.product(listOf("mouse" to 0.92f))
        assertEquals("Computer mouse", mouse.title)
        assertEquals("shopping", mouse.category)
        assertNull(mouse.totalPaise)
    }

    @Test fun mapsMissingModelTextAndRejectsConflictingTotals() {
        assertEquals("mouse", ReceiptParser.modelLabel(673, ""))
        assertEquals("", ReceiptParser.modelLabel(-1, ""))
        val first = ReceiptDraft(kind = "receipt", totalPaise = 15000L)
        val second = first.copy(merchant = "Cafe", totalPaise = 16000L)
        val result = ReceiptExtractor.betterRead(first, second)
        assertTrue(result.mismatch)
        assertNull(result.totalPaise)
        assertEquals("Cafe", result.merchant)
    }

    @Test fun productLeavesBillFieldsEmpty() {
        assertNull(ReceiptParser.product(listOf("Coffee" to 0.69f)).title)
        val draft = ReceiptParser.product(listOf("Coffee" to 0.70f))
        assertEquals("food", draft.category)
        assertNull(draft.date)
        assertNull(draft.totalPaise)
        assertNull(draft.merchant)
    }
}
