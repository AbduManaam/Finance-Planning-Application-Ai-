package app.payplan.mobile.scanpay

import android.app.Activity
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QrScannerResultTest {
    @Test
    fun `first non-blank QR value is picked`() {
        assertNull(QrScannerResult.firstQrValue(listOf(null, "", "   ")))
        assertEquals(
            "upi://pay?pa=shop@ybl",
            QrScannerResult.firstQrValue(listOf("", "upi://pay?pa=shop@ybl", "upi://pay?pa=other@ybl")),
        )
    }

    @Test
    fun `activity result maps OK, cancelled and errors cleanly`() {
        assertEquals(
            QrScannerResult.Outcome.Scanned("upi://pay?pa=shop@ybl"),
            QrScannerResult.interpret(Activity.RESULT_OK, "upi://pay?pa=shop@ybl", null),
        )
        assertEquals(
            QrScannerResult.Outcome.Cancelled,
            QrScannerResult.interpret(Activity.RESULT_CANCELED, null, null),
        )
        assertEquals(
            QrScannerResult.Outcome.Cancelled,
            QrScannerResult.interpret(Activity.RESULT_OK, "", null),
        )
        assertEquals(
            QrScannerResult.Outcome.Failed(QrScannerResult.ERROR_PERMISSION),
            QrScannerResult.interpret(Activity.RESULT_CANCELED, null, QrScannerResult.ERROR_PERMISSION),
        )
        assertEquals(
            QrScannerResult.Outcome.Failed(QrScannerResult.ERROR_UNAVAILABLE),
            QrScannerResult.interpret(Activity.RESULT_CANCELED, null, QrScannerResult.ERROR_UNAVAILABLE),
        )
    }
}
