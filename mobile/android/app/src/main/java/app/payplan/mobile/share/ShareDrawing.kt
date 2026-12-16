package app.payplan.mobile.share

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.graphics.createBitmap
import androidx.core.graphics.withSave
import org.json.JSONObject
import java.io.OutputStream

/** The app's colours (ui/theme tokens): warm off-white, dark green, ink. */
private val BACKGROUND = Color.rgb(0xF4, 0xF1, 0xEA)
private val PRIMARY = Color.rgb(0x1F, 0x6B, 0x52)
private val INK = Color.rgb(0x1C, 0x1B, 0x18)
private val MUTED = Color.rgb(0x5E, 0x5A, 0x52)
private val CARD = Color.WHITE

/** The share card (FR-53): text only from JS, never a rupee amount. */
internal data class CardContent(
    val title: String,
    val big: String,
    val line: String,
    val rows: List<String>,
    val footer: String,
) {
    companion object {
        fun parse(json: String): CardContent {
            val o = JSONObject(json)
            val rows = o.getJSONArray("rows")
            return CardContent(
                title = o.getString("title"),
                big = o.getString("big"),
                line = o.getString("line"),
                rows = List(rows.length()) { rows.getString(it) },
                footer = o.getString("footer"),
            )
        }
    }
}

/** The monthly report (M9): titled sections of label and value rows. */
internal data class ReportContent(
    val title: String,
    val subtitle: String,
    val sections: List<Pair<String, List<Pair<String, String>>>>,
    val footer: String,
) {
    companion object {
        fun parse(json: String): ReportContent {
            val o = JSONObject(json)
            val sections = o.getJSONArray("sections")
            return ReportContent(
                title = o.getString("title"),
                subtitle = o.getString("subtitle"),
                sections =
                    List(sections.length()) { i ->
                        val s = sections.getJSONObject(i)
                        val rows = s.getJSONArray("rows")
                        s.getString("heading") to
                            List(rows.length()) { r ->
                                val row = rows.getJSONArray(r)
                                row.getString(0) to row.getString(1)
                            }
                    },
                footer = o.getString("footer"),
            )
        }
    }
}

private fun paint(
    size: Float,
    color: Int,
    bold: Boolean = false,
): TextPaint =
    TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = size
        this.color = color
        typeface = if (bold) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
    }

/** Draws [text] wrapped to [width] at ([x], [y]); returns the height used. */
private fun Canvas.drawWrapped(
    text: String,
    p: TextPaint,
    x: Float,
    y: Float,
    width: Int,
): Float {
    val layout = StaticLayout.Builder.obtain(text, 0, text.length, p, width).setAlignment(Layout.Alignment.ALIGN_NORMAL).build()
    withSave {
        translate(x, y)
        layout.draw(this)
    }
    return layout.height.toFloat()
}

/** A 1080 × 1350 picture of the card, as a feed post. */
internal fun drawCard(card: CardContent): Bitmap {
    val w = 1080
    val h = 1350
    val bitmap = createBitmap(w, h, Bitmap.Config.ARGB_8888)
    val c = Canvas(bitmap)
    c.drawColor(BACKGROUND)
    val margin = 72f
    val inner = w - (2 * margin).toInt() - 96
    c.drawRoundRect(RectF(margin, margin, w - margin, h - margin), 56f, 56f, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = CARD })
    var y = margin + 72f
    val x = margin + 48f
    y += c.drawWrapped(card.title, paint(52f, INK, bold = true), x, y, inner) + 40f
    y += c.drawWrapped(card.big, paint(200f, PRIMARY, bold = true), x, y, inner) + 8f
    y += c.drawWrapped(card.line, paint(44f, INK), x, y, inner) + 48f
    for (row in card.rows) {
        y += c.drawWrapped("•  $row", paint(40f, MUTED), x, y, inner) + 20f
    }
    c.drawWrapped(card.footer, paint(36f, PRIMARY, bold = true), x, h - margin - 96f, inner)
    return bitmap
}

/** Writes the report as A4 pages (595 × 842 points), starting a new page when one is full. */
internal fun writeReport(
    report: ReportContent,
    out: OutputStream,
) {
    val doc = PdfDocument()
    val pageW = 595
    val pageH = 842
    val margin = 48f
    val width = pageW - 2 * margin.toInt()
    var number = 1
    var page = doc.startPage(PdfDocument.PageInfo.Builder(pageW, pageH, number).create())
    var y = margin
    val title = paint(22f, INK, bold = true)
    val subtitle = paint(12f, MUTED)
    val heading = paint(15f, PRIMARY, bold = true)
    val label = paint(12f, INK)
    val value = paint(12f, INK, bold = true)
    val footer = paint(10f, MUTED)

    fun room(needed: Float) {
        if (y + needed <= pageH - margin - 24f) return
        page.canvas.drawWrapped(report.footer, footer, margin, pageH - margin, width)
        doc.finishPage(page)
        number += 1
        page = doc.startPage(PdfDocument.PageInfo.Builder(pageW, pageH, number).create())
        y = margin
    }

    y += page.canvas.drawWrapped(report.title, title, margin, y, width) + 4f
    y += page.canvas.drawWrapped(report.subtitle, subtitle, margin, y, width) + 20f
    for ((name, rows) in report.sections) {
        room(48f)
        y += page.canvas.drawWrapped(name, heading, margin, y, width) + 8f
        for ((l, v) in rows) {
            room(20f)
            val valueWidth = value.measureText(v)
            val used = page.canvas.drawWrapped(l, label, margin, y, (width - valueWidth - 16f).toInt().coerceAtLeast(80))
            page.canvas.drawText(v, pageW - margin - valueWidth, y - value.ascent(), value)
            y += used + 6f
        }
        y += 14f
    }
    page.canvas.drawWrapped(report.footer, footer, margin, pageH - margin, width)
    doc.finishPage(page)
    doc.writeTo(out)
    doc.close()
}
