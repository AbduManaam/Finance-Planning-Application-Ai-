package app.payplan.mobile.sms

import app.payplan.core.data.sms.SmsDirection
import app.payplan.core.data.sms.SmsInstrument
import app.payplan.core.data.sms.SmsKind
import app.payplan.sms.Sms
import app.payplan.sms.SmsParser
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SmsCaptureTest {
    private val parser = SmsParser()

    private fun captured(
        sender: String,
        body: String,
    ) = SmsCapture.toCaptured(parser.parse(Sms(sender, body, 1_000L)))

    @Test
    fun `a debit keeps only the parsed fields`() {
        val c = captured("VM-HDFCBK", "Sent Rs.450.00 From HDFC Bank A/C *1234 To ZUDIO On 10/12/26 Ref 634512345678")!!
        assertEquals(SmsDirection.Debit, c.direction)
        assertEquals(SmsKind.Normal, c.kind)
        assertEquals(45_000L, c.amountPaise)
        assertEquals("ZUDIO", c.counterparty)
        assertEquals("1234", c.accountLast4)
        assertEquals(1_000L, c.sentAtEpochMs)
        assertEquals(64, c.smsHash.length)
    }

    @Test
    fun `otp, adverts and unknown senders are never stored`() {
        assertNull(captured("VM-HDFCBK", "482913 is OTP for txn of INR 2,500.00 at AMAZON on HDFC Bank card ending 4321."))
        assertNull(captured("VM-HDFCBK-P", "Get a pre-approved personal loan of Rs 5,00,000! Apply now"))
        assertNull(captured("+919876543210", "Rs 5000 credited to your account. Click bit.ly/xyz"))
    }

    @Test
    fun `an unreadable bank sms is stored as unsorted, with no amount`() {
        val c = captured("VM-HDFCBK", "Your A/c XX1234 was debited. Details in the app.")!!
        assertNull(c.direction)
        assertNull(c.amountPaise)
    }

    @Test
    fun `a refund comes through as a credit refund`() {
        val c = captured("VM-YESBNK", "Refund of INR 1,250.00 from FLIPKART credited to your YES BANK A/c XX6666 on 08-12-26.")!!
        assertEquals(SmsDirection.Credit, c.direction)
        assertEquals(SmsKind.Refund, c.kind)
    }

    @Test
    fun `atm withdrawals and credit card swipes keep their instrument`() {
        val atm = captured("VM-ATMSBI", "Rs 2000.00 withdrawn at ATM by SBI Card X1234 on 09Dec26.")!!
        assertEquals(SmsInstrument.Atm, atm.instrument)

        val card = captured("VM-ICICIB", "INR 3,499.00 spent using ICICI Bank Card XX7001 on 06-Dec-26 on AMAZON. Avl Limit: INR 96,501.00.")!!
        assertEquals(SmsInstrument.CreditCard, card.instrument)
    }
}
