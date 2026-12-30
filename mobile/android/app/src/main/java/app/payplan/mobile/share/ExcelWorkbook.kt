package app.payplan.mobile.share

import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.io.Writer
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/**
 * Minimal OOXML (.xlsx) writer for fixed, app-owned table definitions.
 * Uses a shared string table (`xl/sharedStrings.xml`) and explicit XML
 * declarations so Android/WPS/Excel/Sheets viewers always render all text
 * and numeric cells reliably without formula evaluation.
 */
internal object ExcelWorkbook {
    private const val XML_HEADER = """<?xml version="1.0" encoding="UTF-8" standalone="yes"?>"""
    private const val MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    private const val REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    private const val PACKAGE = "http://schemas.openxmlformats.org/package/2006"
    private const val MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    private val illegal = Regex("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\uFFFE\\uFFFF]")
    private val badSheetChars = Regex("[\\\\/?*\\[\\]:]")
    private val decimal = Regex("-?[0-9]+[.][0-9]{2}")

    private fun escape(value: String): String =
        illegal
            .replace(value, "")
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")

    private fun safeSheetName(
        raw: String,
        index: Int,
        used: MutableSet<String>,
    ): String {
        val cleaned = badSheetChars.replace(illegal.replace(raw.trim(), ""), " ").trim().ifEmpty { "Sheet$index" }
        var candidate = cleaned.take(31)
        var n = 2
        while (!used.add(candidate.lowercase())) {
            val suffix = " ($n)"
            candidate = cleaned.take(31 - suffix.length) + suffix
            n++
        }
        return candidate
    }

    private class SharedStrings {
        private val indexByText = LinkedHashMap<String, Int>()
        val items = ArrayList<String>()
        var totalRefs = 0
            private set

        fun intern(text: String): Int {
            totalRefs++
            return indexByText.getOrPut(text) {
                val idx = items.size
                items.add(text)
                idx
            }
        }
    }

    fun write(
        json: String,
        output: OutputStream,
    ) {
        val sheets = JSONArray(json)
        val count = sheets.length()
        val indices = 1..count
        val usedNames = HashSet<String>()
        val sheetNames =
            (0 until count).map { i ->
                safeSheetName(sheets.getJSONObject(i).getString("name"), i + 1, usedNames)
            }
        val strings = SharedStrings()
        val sheetXmls =
            (0 until count).map { i ->
                buildSheetXml(sheets.getJSONObject(i), strings)
            }

        ZipOutputStream(output).use { zip ->
            val writer = zip.bufferedWriter(Charsets.UTF_8)
            fun entry(
                path: String,
                content: Writer.() -> Unit,
            ) {
                zip.putNextEntry(ZipEntry(path))
                writer.write(XML_HEADER)
                writer.write("\n")
                writer.content()
                writer.flush()
                zip.closeEntry()
            }
            entry("[Content_Types].xml") {
                write("""<Types xmlns="$PACKAGE/content-types">
                    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                    <Default Extension="xml" ContentType="application/xml"/>
                    <Override PartName="/xl/workbook.xml" ContentType="$MIME.sheet.main+xml"/>
                    <Override PartName="/xl/styles.xml" ContentType="$MIME.styles+xml"/>
                    <Override PartName="/xl/sharedStrings.xml" ContentType="$MIME.sharedStrings+xml"/>""")
                for (i in indices) {
                    write("""<Override PartName="/xl/worksheets/sheet$i.xml" ContentType="$MIME.worksheet+xml"/>""")
                }
                write("</Types>")
            }
            entry("_rels/.rels") {
                write("""<Relationships xmlns="$PACKAGE/relationships">
                    <Relationship Id="rId1" Type="$REL/officeDocument" Target="xl/workbook.xml"/>
                    </Relationships>""")
            }
            entry("xl/_rels/workbook.xml.rels") {
                write("""<Relationships xmlns="$PACKAGE/relationships">""")
                for (i in indices) {
                    write("""<Relationship Id="rId$i" Type="$REL/worksheet" Target="worksheets/sheet$i.xml"/>""")
                }
                write("""<Relationship Id="rId${count + 1}" Type="$REL/styles" Target="styles.xml"/>""")
                write("""<Relationship Id="rId${count + 2}" Type="$REL/sharedStrings" Target="sharedStrings.xml"/>""")
                write("</Relationships>")
            }
            entry("xl/workbook.xml") {
                write("""<workbook xmlns="$MAIN" xmlns:r="$REL"><sheets>""")
                for (i in indices) {
                    val name = escape(sheetNames[i - 1])
                    write("""<sheet name="$name" sheetId="$i" r:id="rId$i"/>""")
                }
                write("</sheets></workbook>")
            }
            entry("xl/styles.xml") { write(styles) }
            entry("xl/sharedStrings.xml") {
                write("""<sst xmlns="$MAIN" count="${strings.totalRefs}" uniqueCount="${strings.items.size}">""")
                for (s in strings.items) {
                    val text = escape(s)
                    write("""<si><t xml:space="preserve">$text</t></si>""")
                }
                write("</sst>")
            }
            for (i in indices) {
                entry("xl/worksheets/sheet$i.xml") { write(sheetXmls[i - 1]) }
            }
        }
    }

    private fun buildSheetXml(
        table: JSONObject,
        strings: SharedStrings,
    ): String {
        val widths = table.getJSONArray("widths")
        val data = table.getJSONArray("rows")
        val header = table.getJSONArray("headers")
        val money = table.getJSONArray("currency")
        val amounts = (0 until money.length()).map { money.getInt(it) }.toSet()
        val columns = header.length()
        require(columns in 1..26 && widths.length() == columns && data.length() < 1_048_576)
        val end = ('A' + (columns - 1)).toString() + (data.length() + 1)

        val sb = StringBuilder(2048)
        sb.append("""<worksheet xmlns="$MAIN"><dimension ref="A1:$end"/>""")
        sb.append("""<sheetViews><sheetView workbookViewId="0" showGridLines="1">""")
        sb.append("""<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>""")
        sb.append("</sheetView></sheetViews><cols>")
        for (i in 1..columns) {
            val width = widths.getInt(i - 1)
            sb.append("""<col min="$i" max="$i" width="$width" customWidth="1"/>""")
        }
        sb.append("</cols><sheetData>")
        for (index in 0..data.length()) {
            val row = if (index == 0) header else data.getJSONArray(index - 1)
            val number = index + 1
            val stripe = if (index % 2 == 0) 2 else 0
            sb.append("""<row r="$number" """)
            if (index == 0) sb.append("""ht="30" customHeight="1" """)
            sb.append(">")
            for (col in 0 until columns) {
                val ref = ('A' + col).toString() + number
                val raw = if (row.isNull(col)) "" else row.get(col).toString()
                if (index > 0 && col in amounts && decimal.matches(raw) && raw.count { it.isDigit() } <= 15) {
                    val style = 3 + stripe
                    sb.append("""<c r="$ref" s="$style"><v>$raw</v></c>""")
                } else if (index > 0 && raw.isNotEmpty() && raw.all { it.isDigit() } && raw.length <= 15 && col !in amounts) {
                    val style = 2 + stripe
                    sb.append("""<c r="$ref" s="$style"><v>$raw</v></c>""")
                } else {
                    val style = if (index == 0) 1 else 2 + stripe
                    val strIdx = strings.intern(raw)
                    sb.append("""<c r="$ref" s="$style" t="s"><v>$strIdx</v></c>""")
                }
            }
            sb.append("</row>")
        }
        sb.append("</sheetData>")
        if (data.length() > 0) sb.append("""<autoFilter ref="A1:$end"/>""")
        sb.append("</worksheet>")
        return sb.toString()
    }

    private val styles = """
        <styleSheet xmlns="$MAIN">
        <fonts count="2">
          <font><sz val="11"/><color rgb="FF183430"/><name val="Calibri"/></font>
          <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
        </fonts>
        <fills count="4">
          <fill><patternFill patternType="none"/></fill>
          <fill><patternFill patternType="gray125"/></fill>
          <fill><patternFill patternType="solid"><fgColor rgb="FF105543"/><bgColor indexed="64"/></patternFill></fill>
          <fill><patternFill patternType="solid"><fgColor rgb="FFEAF5EF"/><bgColor indexed="64"/></patternFill></fill>
        </fills>
        <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
        <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
        <cellXfs count="6">
          <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
          <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFill="1" applyFont="1" applyAlignment="1">
            <alignment vertical="center" wrapText="1"/>
          </xf>
          ${rowStyles(0)}
          ${rowStyles(3)}
        </cellXfs>
        <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
        </styleSheet>
    """.trimIndent()

    private fun rowStyles(fill: Int): String =
        """
        <xf numFmtId="0" fontId="0" fillId="$fill" borderId="0" xfId="0" applyFill="1" applyAlignment="1">
          <alignment vertical="center" wrapText="1"/>
        </xf>
        <xf numFmtId="4" fontId="0" fillId="$fill" borderId="0" xfId="0" applyFill="1" applyNumberFormat="1" applyAlignment="1">
          <alignment horizontal="right" vertical="center"/>
        </xf>
        """
}
