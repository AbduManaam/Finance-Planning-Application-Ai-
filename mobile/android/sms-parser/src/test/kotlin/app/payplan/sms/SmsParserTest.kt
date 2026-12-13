package app.payplan.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SmsParserTest {
    private val parser = SmsParser()
    private val debit = Sms("VM-HDFCBK", "Sent Rs.1,234.5 From HDFC Bank A/C *1234 To ZUDIO On 10/12/26 Ref 1", 1_000L)

    @Test
    fun amountsAreReadAsIntegerPaise() {
        assertEquals(123_450L, SmsParser.toPaise("1,234.5"))
        assertEquals(45_000L, SmsParser.toPaise("450.00"))
        assertEquals(45_000L, SmsParser.toPaise("450"))
        assertEquals(1L, SmsParser.toPaise("0.01"))
        assertEquals(1_000_000_000_000_000L, SmsParser.toPaise("10000000000000"))
    }

    @Test
    fun badAmountsAreRejected() {
        assertNull(SmsParser.toPaise("0"))
        assertNull(SmsParser.toPaise("0.00"))
        assertNull(SmsParser.toPaise("1.234"))
        assertNull(SmsParser.toPaise("1.2.3"))
        assertNull(SmsParser.toPaise("10000000000001"))
        assertNull(SmsParser.toPaise("99999999999999999999"))
    }

    @Test
    fun resultNeverCarriesTheSmsText() {
        // FR-29: only amount, counterparty, last 4 digits, time and hash.
        val result = parser.parse(debit)
        assertTrue(result is SmsResult.Transaction)
        assertFalse(result.toString().contains("Sent Rs"))
        assertFalse(result.toString().contains("Ref 1"))
    }

    @Test
    fun hashIsStableAndDependsOnEveryField() {
        // FR-78: the receiver and the inbox catch-up must agree on the hash.
        val same = SmsParser.hashOf(debit.copy(sender = " vm-hdfcbk "))
        assertEquals(SmsParser.hashOf(debit), same)
        assertEquals(64, same.length)
        assertNotEquals(same, SmsParser.hashOf(debit.copy(sentAtMillis = 1_001L)))
        assertNotEquals(same, SmsParser.hashOf(debit.copy(body = debit.body + " ")))
    }

    @Test
    fun parsingIsDeterministic() {
        assertEquals(parser.parse(debit), parser.parse(debit))
    }

    @Test
    fun knownSenderWithUnreadableAmountIsUnsorted() {
        val result = parser.parse(Sms("VM-HDFCBK", "Your A/c XX1234 was debited. Details in the app.", 5L))
        assertEquals(SmsResult.Unsorted(5L, SmsParser.hashOf(Sms("VM-HDFCBK", "Your A/c XX1234 was debited. Details in the app.", 5L))), result)
    }

    @Test
    fun rulesFromTheServerReplaceTheDefaults() {
        // FR-74: a new sender works without an app release.
        val rules = SmsRules.DEFAULT.copy(senders = SmsRules.DEFAULT.senders + "newbnk")
        val sms = debit.copy(sender = "VM-NEWBNK")
        assertEquals(SkipReason.UnknownSender, (parser.parse(sms) as SmsResult.Skipped).reason)
        assertTrue(SmsParser(rules).parse(sms) is SmsResult.Transaction)
    }

    @Test
    fun longCounterpartyIsCut() {
        val name = "A".repeat(55)
        val result = parser.parse(debit.copy(body = "Sent Rs.10 From HDFC Bank A/C *1234 To $name On 10/12/26")) as SmsResult.Transaction
        assertEquals(SmsParser.MAX_COUNTERPARTY, result.counterparty!!.length)
    }

    @Test
    fun atmWithdrawalsAreClassifiedAsAtmNotFailedOrCreditCard() {
        val sbiAtm =
            parser.parse(
                Sms("VM-ATMSBI", "Dear Customer, transaction number 1234 for Rs.2000.00 by SBI Debit Card X1234 done at ATM on 09Dec26.", 1_000L),
            ) as SmsResult.Transaction
        assertEquals(Direction.Debit, sbiAtm.direction)
        assertEquals(TxnKind.Normal, sbiAtm.kind)
        assertEquals(SmsInstrument.Atm, sbiAtm.instrument)
        assertEquals(200_000L, sbiAtm.amountPaise)

        val failedAtm =
            parser.parse(
                Sms("VM-ATMSBI", "ATM withdrawal of Rs.2000.00 on Card X1234 failed on 09Dec26.", 1_000L),
            ) as SmsResult.Transaction
        assertEquals(TxnKind.Failed, failedAtm.kind)
        assertEquals(SmsInstrument.Bank, failedAtm.instrument)
    }

    @Test
    fun creditCardSwipesCountOnSwipeDateAndBillPaymentsSkipDoubleCounting() {
        val swipe =
            parser.parse(
                Sms("VM-ICICIB", "INR 3,499.00 spent using ICICI Bank Card XX7001 on 06-Dec-26 on AMAZON. Avl Limit: INR 96,501.00.", 1_000L),
            ) as SmsResult.Transaction
        assertEquals(Direction.Debit, swipe.direction)
        assertEquals(TxnKind.Normal, swipe.kind)
        assertEquals(SmsInstrument.CreditCard, swipe.instrument)

        val bill =
            parser.parse(
                Sms("VM-HDFCBK", "Rs.3,499.00 debited from A/c XX1234 towards ICICI Credit Card XX7001 bill payment.", 1_000L),
            )
        assertEquals(SkipReason.OwnTransfer, (bill as SmsResult.Skipped).reason)
    }
}
