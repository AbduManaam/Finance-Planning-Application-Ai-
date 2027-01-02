package app.payplan.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsExtensionsTest {
    private val rules = SmsExtensions(listOf("HDFCBK|debit|charged", "NEWBNK|credit|funds added"))
    private val sms = Sms("VM-HDFCBK", "INR 450 charged from A/C *1234", 1000L)

    @Test fun onlyAddsScopedBankFormats() {
        assertTrue(SmsExtensions().parse(sms) is SmsResult.Skipped)
        val debit = rules.parse(sms) as SmsResult.Transaction
        assertEquals(Direction.Debit, debit.direction)
        assertEquals(45000L, debit.amountPaise)
        val credit = rules.parse(Sms("AD-NEWBNK-S", "INR 20 funds added to A/C *4567", 1001L))
        assertEquals(Direction.Credit, (credit as SmsResult.Transaction).direction)
    }

    @Test fun preservesProtectedResults() {
        listOf(
            sms.copy(sender = "VM-NEWBNK"),
            sms.copy(sender = "AD-HDFCBK-P"),
            sms.copy(sender = "9876543210"),
            sms.copy(body = "OTP 456732 " + sms.body),
            sms.copy(body = "INR 450 charged"),
            sms.copy(body = sms.body + " at ATM"),
            sms.copy(body = sms.body + " offer"),
            sms.copy(body = sms.body + " failed"),
            sms.copy(body = sms.body + " credited"),
            sms.copy(body = sms.body + " reversed"),
            sms.copy(body = sms.body + " to A/C *5678"),
        ).forEach {
            val own = setOf("1234", "5678")
            assertEquals(it.body, SmsParser().parse(it, own), rules.parse(it, own))
        }
    }

    @Test fun conflictingDirectionsNeverCreateTransactions() {
        val both = SmsExtensions(listOf("NEWBNK|credit|added", "NEWBNK|debit|charged"))
        listOf("charged and added", "charged then credited", "debited then added").forEach {
            val message = Sms("VM-NEWBNK", "INR 500 $it to A/C *1234", 1000)
            assertEquals(SmsParser().parse(message), both.parse(message))
        }
    }

    @Test fun rejectsUnsafeRules() {
        listOf("ALL|credit|credited", "NEWBNK|debit|.*", "NEWBNK|write|charged",
            "NEWBNK|credit|debited").forEach { assertTrue(runCatching { SmsExtensions(listOf(it)) }.isFailure) }
        assertTrue(runCatching { SmsExtensions(List(33) { "NEWBNK|credit|added" }) }.isFailure)
    }
}
