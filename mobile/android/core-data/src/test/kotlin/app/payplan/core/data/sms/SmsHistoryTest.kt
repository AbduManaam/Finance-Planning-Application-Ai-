package app.payplan.core.data.sms

import org.junit.Assert.assertEquals
import org.junit.Test

class SmsHistoryTest {
    private val debit = CapturedSms("a", SmsDirection.Debit, SmsKind.Normal, 4500L, "Shop", "1234", 100L)

    @Test
    fun `repeat hashes are dropped before pairing reversals`() {
        val other = debit.copy(smsHash = "other")
        val reversal = debit.copy(smsHash = "undo", kind = SmsKind.Reversal, sentAtEpochMs = 200L)
        val batch = historyBatch(listOf(debit, debit, other, reversal, reversal))
        assertEquals(listOf(debit), batch.items)
        assertEquals(2, batch.duplicates)
    }

    @Test
    fun `dates and instruments survive and equal amounts are not duplicates`() {
        val atm = debit.copy(smsHash = "b", instrument = SmsInstrument.Atm, sentAtEpochMs = 200L)
        val credit = debit.copy(smsHash = "c", direction = SmsDirection.Credit, sentAtEpochMs = 300L)
        val unreadable = debit.copy(smsHash = "d", amountPaise = null, direction = null)
        assertEquals(listOf(credit, atm, debit), historyCandidates(listOf(debit, credit, unreadable, atm)))
    }

    @Test
    fun `reversal removes only a matching debit and never posts against another account`() {
        val other = debit.copy(smsHash = "b", accountLast4 = "9876", sentAtEpochMs = 200L)
        val reversal = debit.copy(smsHash = "c", direction = SmsDirection.Credit, kind = SmsKind.Reversal, sentAtEpochMs = 300L)
        assertEquals(listOf(other), historyCandidates(listOf(reversal, other, debit)))
    }
}
