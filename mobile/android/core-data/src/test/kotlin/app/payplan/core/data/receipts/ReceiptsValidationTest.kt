package app.payplan.core.data.receipts

import app.payplan.core.data.ledger.Spend
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class ReceiptsValidationTest {
    @Test
    fun `valid receipt has no problems`() {
        val valid =
            NewReceipt(
                spendId = 4L,
                title = "Washing machine invoice",
                merchant = "Croma",
                amountPaise = 2_499_900L,
                category = "shopping",
                warrantyUntil = LocalDate.of(2028, 12, 10),
                note = "2 year warranty",
                filePath = "/data/user/0/app.payplan.mobile/files/receipts/r1.jpg",
                fileSizeBytes = 142_000L,
            )
        assertTrue(valid.validate().isEmpty())
        assertTrue(valid.copy(fileSizeBytes = 199_999L).validate().isEmpty())
        assertTrue(ReceiptProblem.FileMissing in valid.copy(fileSizeBytes = 200_000L).validate())
    }

    @Test
    fun `blank title, missing file, and non-positive or oversized amounts are rejected`() {
        val invalid =
            NewReceipt(
                title = "   ",
                merchant = "x".repeat(Spend.MAX_NAME + 1),
                amountPaise = 0L,
                filePath = "",
                fileSizeBytes = 0L,
            )
        assertEquals(
            setOf(
                ReceiptProblem.TitleMissing,
                ReceiptProblem.TextTooLong,
                ReceiptProblem.AmountNotPositive,
                ReceiptProblem.FileMissing,
            ),
            invalid.validate().toSet(),
        )
    }

    @Test
    fun `amount above engine ceiling is rejected`() {
        val oversized =
            NewReceipt(
                title = "Big item",
                amountPaise = Spend.MAX_AMOUNT_PAISE + 1,
                filePath = "/tmp/receipt.jpg",
                fileSizeBytes = 500L,
            )
        assertEquals(listOf(ReceiptProblem.AmountTooLarge), oversized.validate())
    }
}
