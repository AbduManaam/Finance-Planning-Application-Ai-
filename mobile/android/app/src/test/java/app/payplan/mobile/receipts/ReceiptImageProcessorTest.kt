package app.payplan.mobile.receipts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class ReceiptImageProcessorTest {
    @get:Rule
    val temp = TemporaryFolder()

    @Test
    fun `scales large receipt photos proportionally to 1600px max edge`() {
        assertEquals(1600 to 1200, ReceiptImageProcessor.scaledSize(4000, 3000))
        assertEquals(900 to 1600, ReceiptImageProcessor.scaledSize(1800, 3200))
        assertEquals(1200 to 800, ReceiptImageProcessor.scaledSize(1200, 800))
    }

    @Test
    fun `deleteIfOwned only removes files strictly inside receipts directory`() {
        val receiptsDir = temp.newFolder("receipts")
        val inside = File(receiptsDir, "receipt-1.jpg").apply { writeText("jpg") }
        val outside = temp.newFile("secret.db").apply { writeText("db") }

        assertTrue(ReceiptImageProcessor.isInsideDirectory(receiptsDir, inside))
        assertFalse(ReceiptImageProcessor.isInsideDirectory(receiptsDir, outside))
        assertFalse(ReceiptImageProcessor.deleteIfOwned(receiptsDir, "${receiptsDir.absolutePath}/../secret.db"))
        assertTrue(outside.exists())

        assertTrue(ReceiptImageProcessor.deleteIfOwned(receiptsDir, inside.absolutePath))
        assertFalse(inside.exists())
    }
}
