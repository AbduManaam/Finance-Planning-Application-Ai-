package app.payplan.mobile.receipts

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Test

/** Only synthetic receipts or explicitly supplied public test assets, never the device gallery. */
class RecognitionDeviceTest {
    private fun fixture(name: String): Bitmap {
        val assets = InstrumentationRegistry.getInstrumentation().context.assets
        assumeTrue("Optional public fixture: $name", assets.list("").orEmpty().contains(name))
        return assets.open(name).use { requireNotNull(BitmapFactory.decodeStream(it)) }
    }

    @Test fun printedReceipt() {
        val bitmap = Bitmap.createBitmap(900, 960, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        val ink = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 36f
            typeface = Typeface.MONOSPACE
            color = Color.BLACK
        }
        listOf(
            "Blue Cafe", "Tax Invoice", "Date 05/06/2026", "Item       Qty    Rate    Amount",
            "Dosa         2   60.00    120.00", "Coffee       1   30.00     30.00",
            "CGST 5%                     7.50", "SGST 5%                     7.50", "Grand Total               165.00",
        ).forEachIndexed { i, line -> canvas.drawText(line, 50f, 85f + 85f * i, ink) }
        val draft = ReceiptExtractor.extract(bitmap)
        assertEquals("Blue Cafe", draft.getString("merchant"))
        assertEquals("2026-06-05", draft.getString("date"))
        assertEquals(2, draft.getJSONArray("items").length())
        assertEquals(2, draft.getJSONArray("taxes").length())
        assertEquals(16500L, draft.getLong("totalPaise"))
    }

    @Test fun publicBillPhoto() {
        val draft = ReceiptExtractor.extract(fixture("bill.jpg"))
        assertEquals("receipt", draft.getString("kind"))
        assertEquals(18800L, draft.optLong("totalPaise", -1L))
    }

    @Test fun publicMousePhoto() {
        val draft = ReceiptExtractor.extract(fixture("mouse.jpg"))
        assertEquals("Computer mouse", draft.optString("title"))
        assertEquals("shopping", draft.optString("category"))
        check(draft.isNull("merchant") && draft.isNull("date") && draft.isNull("totalPaise"))
    }
}
