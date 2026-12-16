package app.payplan.mobile.share

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.ZipInputStream
import javax.xml.parsers.DocumentBuilderFactory

class ExcelWorkbookTest {
    @Test
    fun `workbook preserves Unicode and treats formula-like notes as literal text`() {
        val sample = """[
            {"name":"Expenses","headers":["ID","Note","Amount (₹)"],"widths":[10,34,20],"currency":[2],
             "rows":[[1,"=A1 & ചായ <tea>","123.40"],[2,null,"200.00"]]},
            {"name":"Goals","headers":["Goal"],"widths":[26],"currency":[],"rows":[]}
        ]"""
        val stream = ByteArrayOutputStream()
        ExcelWorkbook.write(sample, stream)
        val parts = mutableMapOf<String, org.w3c.dom.Document>()
        val parser = DocumentBuilderFactory.newInstance().apply { isNamespaceAware = true }.newDocumentBuilder()
        ZipInputStream(stream.toByteArray().inputStream()).use { zip ->
            while (true) {
                val entry = zip.nextEntry ?: break
                parts[entry.name] = parser.parse(zip.readBytes().inputStream())
            }
        }
        assertEquals(7, parts.size)
        assertEquals(2, parts.getValue("xl/workbook.xml").getElementsByTagName("sheet").length)
        val sheet = parts.getValue("xl/worksheets/sheet1.xml")
        assertEquals("=A1 & ചായ <tea>", sheet.getElementsByTagName("t").item(4).textContent)
        assertEquals(0, sheet.getElementsByTagName("f").length)
        assertEquals("123.40", sheet.getElementsByTagName("v").item(0).textContent)
        assertEquals("A1:C3", sheet.getElementsByTagName("autoFilter").item(0).attributes.getNamedItem("ref").nodeValue)
        assertTrue(sheet.getElementsByTagName("pane").length == 1)
    }
}
