package app.payplan.mobile.scanpay

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class UpiHandOffTest {
    @Test
    fun `only upi pay links with a payee address are sent`() {
        assertTrue(UpiHandOff.isPayLink("upi://pay?pa=freshmart@okaxis&pn=Fresh%20Mart&am=540.00&cu=INR"))
        assertTrue(UpiHandOff.isPayLink("UPI://pay?pn=Shop&pa=shop@ybl"))
        assertFalse(UpiHandOff.isPayLink("upi://pay?pn=Shop"))
        assertFalse(UpiHandOff.isPayLink("upi://mandate?pa=shop@ybl"))
        assertFalse(UpiHandOff.isPayLink("https://evil.example/?pa=shop@ybl"))
        assertFalse(UpiHandOff.isPayLink("intent://pay?pa=shop@ybl#Intent;end"))
        assertFalse(UpiHandOff.isPayLink("upi://pay?pa=shop@ybl\n&am=1"))
        assertFalse(UpiHandOff.isPayLink("upi://pay?pa=shop@ybl&tn=" + "x".repeat(UpiHandOff.MAX_LENGTH)))
    }

    @Test
    fun `only the status of the UPI app's answer is kept`() {
        assertEquals("success", UpiHandOff.status("txnId=AB1&responseCode=00&Status=SUCCESS&txnRef=9"))
        assertEquals("failure", UpiHandOff.status("txnId=AB1&responseCode=ZD&Status=FAILURE"))
        assertEquals("submitted", UpiHandOff.status("Status=SUBMITTED"))
        assertEquals("success", UpiHandOff.status("status=success"))
        assertEquals("unknown", UpiHandOff.status(null))
        assertEquals("unknown", UpiHandOff.status("responseCode=00"))
    }
}
