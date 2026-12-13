package app.payplan.mobile.scanpay

import org.junit.Assert.assertEquals
import org.junit.Test

class QrImageScannerTest {
    @Test
    fun `images within max edge keep original dimensions`() {
        assertEquals(1080 to 1920, QrImageScanner.scaledTargetSize(1080, 1920))
        assertEquals(2048 to 1024, QrImageScanner.scaledTargetSize(2048, 1024))
    }

    @Test
    fun `large camera photos scale down proportionally to max edge`() {
        assertEquals(2048 to 1536, QrImageScanner.scaledTargetSize(4096, 3072))
        assertEquals(1024 to 2048, QrImageScanner.scaledTargetSize(3000, 6000))
    }
}
