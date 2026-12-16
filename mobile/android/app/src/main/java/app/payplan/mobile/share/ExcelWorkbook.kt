package app.payplan.mobile.share

import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStream
import java.io.Writer
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

/** Minimal .xlsx package for fixed, app-owned table definitions. Notes are always inline text. */
internal object ExcelWorkbook {
    private const val MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    private const val REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    private const val PACKAGE = "http://schemas.openxmlformats.org/package/2006"
    private const val MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    private val illegal = Regex("[\\x00-\\x08\\x0B\\x0C\\x0E-\\x1F\\uFFFE\\uFFFF]")
    private val decimal = Regex("-?[0-9]+[.][0-9]{2}")

    private fun escape(value: String): String =
        illegal.replace(value, "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;")

    fun write(json: String, output: OutputStream) {
        val sheets = JSONArray(json)
        val indices = 1..sheets.length()
        ZipOutputStream(output).use { zip ->
            val writer = zip.bufferedWriter()
            fun entry(path: String, content: Writer.() -> Unit) {
                zip.putNextEntry(ZipEntry(path))
                writer.content()
                writer.flush()
                zip.closeEntry()
            }
            entry("[Content_Types].xml") {
                write("""<Types xmlns="$PACKAGE/content-types">
                    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
                    <Default Extension="xml" ContentType="application/xml"/>
                    <Override PartName="/xl/workbook.xml" ContentType="$MIME.sheet.main+xml"/>
                    <Override PartName="/xl/styles.xml" ContentType="$MIME.styles+xml"/>""")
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
                write("""<Relationship Id="styles" Type="$REL/styles" Target="styles.xml"/></Relationships>""")
            }
            entry("xl/workbook.xml") {
                write("""<workbook xmlns="$MAIN" xmlns:r="$REL"><sheets>""")
                for (i in indices) {
                    val name = escape(sheets.getJSONObject(i - 1).getString("name"))
                    write("""<sheet name="$name" sheetId="$i" r:id="rId$i"/>""")
                }
                write("</sheets></workbook>")
            }
            entry("xl/styles.xml") { write(styles) }
            for (i in indices) {
                entry("xl/worksheets/sheet$i.xml") { sheet(sheets.getJSONObject(i - 1)) }
            }
        }
    }

    private fun Writer.sheet(table: JSONObject) {
        val widths = table.getJSONArray("widths")
        val data = table.getJSONArray("rows")
        val header = table.getJSONArray("headers")
        val money = table.getJSONArray("currency")
        val amounts = (0 until money.length()).map { money.getInt(it) }.toSet()
        val columns = header.length()
        require(columns in 1..26 && widths.length() == columns && data.length() < 1_048_576)
        val end = ('A' + (columns - 1)).toString() + (data.length() + 1)
        write("""<worksheet xmlns="$MAIN"><dimension ref="A1:$end"/>
            <sheetViews><sheetView workbookViewId="0" showGridLines="0">
            <pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>
            </sheetView></sheetViews><cols>""")
        for (i in 1..columns) {
            val width = widths.getInt(i - 1)
            write("""<col min="$i" max="$i" width="$width" customWidth="1"/>""")
        }
        write("</cols><sheetData>")
        for (index in 0..data.length()) {
            val row = if (index == 0) header else data.getJSONArray(index - 1)
            val number = index + 1
            val stripe = if (index % 2 == 0) 2 else 0
            write("""<row r="$number" """)
            if (index == 0) write("""ht="30" customHeight="1" """)
            write(">")
            for (col in 0 until columns) {
                val ref = ('A' + col).toString() + number
                val value = if (row.isNull(col)) "" else row.get(col).toString()
                if (index > 0 && col in amounts && decimal.matches(value) && value.count { it.isDigit() } <= 15) {
                    val style = 3 + stripe
                    write("""<c r="$ref" s="$style"><v>$value</v></c>""")
                } else {
                    val style = if (index == 0) 1 else 2 + stripe
                    val text = escape(value)
                    write("""<c r="$ref" s="$style" t="inlineStr"><is><t xml:space="preserve">$text</t></is></c>""")
                }
            }
            write("</row>")
        }
        write("</sheetData>")
        if (data.length() > 0) write("""<autoFilter ref="A1:$end"/>""")
        write("</worksheet>")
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
