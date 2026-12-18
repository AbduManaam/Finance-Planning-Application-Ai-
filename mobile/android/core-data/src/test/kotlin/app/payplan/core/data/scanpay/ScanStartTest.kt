package app.payplan.core.data.scanpay

import app.payplan.core.data.ledger.BucketKind
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendProblem
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ScanStartTest {
    @Test
    fun `valid scan start has no validation problems`() {
        val valid =
            ScanStart(
                payeeName = "Fresh Mart",
                amountPaise = 54_000L,
                bucketName = "Spend",
                bucketKind = BucketKind.Spend,
                category = "food",
            )
        assertTrue(valid.validate().isEmpty())
    }

    @Test
    fun `invalid amount, blank bucket, and overlong payee are rejected without duplicate text problem`() {
        val invalid =
            ScanStart(
                payeeName = "P".repeat(Spend.MAX_NAME + 1),
                amountPaise = 0L,
                bucketName = " ",
                bucketKind = BucketKind.Spend,
                category = "C".repeat(Spend.MAX_NAME + 1),
            )
        assertEquals(
            listOf(
                SpendProblem.AmountNotPositive,
                SpendProblem.BucketMissing,
                SpendProblem.TextTooLong,
            ),
            invalid.validate(),
        )
    }

    @Test
    fun `oversized amount and overlong payee only are rejected`() {
        val badAmount =
            ScanStart(
                payeeName = "Merchant",
                amountPaise = Spend.MAX_AMOUNT_PAISE + 1L,
                bucketName = "Spend",
                bucketKind = BucketKind.Spend,
                category = null,
            )
        assertEquals(listOf(SpendProblem.AmountTooLarge), badAmount.validate())

        val badPayee =
            ScanStart(
                payeeName = "P".repeat(Spend.MAX_NAME + 1),
                amountPaise = 10_000L,
                bucketName = "Spend",
                bucketKind = BucketKind.Spend,
                category = null,
            )
        assertEquals(listOf(SpendProblem.TextTooLong), badPayee.validate())
    }
}
