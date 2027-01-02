package app.payplan.mobile.share

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.util.zip.ZipInputStream
import javax.xml.parsers.DocumentBuilderFactory

class ExcelWorkbookTest {
    @Test
    fun `workbook writes sharedStrings, preserves Unicode, and treats formula-like notes as literal text`() {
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
        assertEquals(8, parts.size)
        assertTrue(parts.containsKey("xl/sharedStrings.xml"))
        assertEquals(2, parts.getValue("xl/workbook.xml").getElementsByTagName("sheet").length)

        val shared = parts.getValue("xl/sharedStrings.xml")
        val stringTexts = (0 until shared.getElementsByTagName("t").length).map { shared.getElementsByTagName("t").item(it).textContent }
        assertTrue(stringTexts.contains("=A1 & ചായ <tea>"))
        assertTrue(stringTexts.contains("Amount (₹)"))

        val sheet = parts.getValue("xl/worksheets/sheet1.xml")
        assertEquals(0, sheet.getElementsByTagName("f").length)
        val cellValues = (0 until sheet.getElementsByTagName("v").length).map { sheet.getElementsByTagName("v").item(it).textContent }
        assertTrue(cellValues.contains("123.40"))
        assertTrue(cellValues.contains("200.00"))
        assertEquals("A1:C3", sheet.getElementsByTagName("autoFilter").item(0).attributes.getNamedItem("ref").nodeValue)
        assertTrue(sheet.getElementsByTagName("pane").length == 1)
    }

    @Test
    fun `workbook sanitizes invalid, duplicate, empty, and over-long sheet names and strips control chars`() {
        val longName = "Available money checks beyond limit"
        val sample = """[
            {"name":"A/B:C*D?[E]","headers":["ID","Title"],"widths":[10,20],"currency":[],"rows":[[1,"Clean\u0000\u0007 Text"]]},
            {"name":"$longName","headers":["ID"],"widths":[10],"currency":[],"rows":[]},
            {"name":"$longName","headers":["ID"],"widths":[10],"currency":[],"rows":[]},
            {"name":"   ","headers":["ID"],"widths":[10],"currency":[],"rows":[]}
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
        assertEquals(10, parts.size)
        val sheets = parts.getValue("xl/workbook.xml").getElementsByTagName("sheet")
        assertEquals(4, sheets.length)
        val names = (0 until sheets.length).map { sheets.item(it).attributes.getNamedItem("name").nodeValue }
        assertEquals("A B C D  E", names[0])
        assertEquals(31, names[1].length)
        assertEquals(31, names[2].length)
        assertTrue(names[1] != names[2])
        assertEquals("Sheet4", names[3])
        assertEquals(4, names.map { it.lowercase() }.toSet().size)

        val shared = parts.getValue("xl/sharedStrings.xml")
        val stringTexts = (0 until shared.getElementsByTagName("t").length).map { shared.getElementsByTagName("t").item(it).textContent }
        assertTrue(stringTexts.contains("Clean Text"))
        assertEquals(0, parts.getValue("xl/worksheets/sheet2.xml").getElementsByTagName("autoFilter").length)
    }

    @Test
    fun `synthetic full 8-sheet export validates OOXML parts, row counts, and numeric financial values`() {
        val sample = """[
            {"name":"Expenses","headers":["Date","Description","Amount (₹)","Category","Paid with","Bucket","Source","ID"],"widths":[16,34,19,19,16,20,16,10],"currency":[2],"rows":[["2026-11-15","ചായ <tea>","200.00","Food","UPI","Spend","Manual",1]]},
            {"name":"Income","headers":["Source","Amount (₹)","Frequency","Pay day","Type","Pays bills","ID"],"widths":[29,19,18,13,20,14,10],"currency":[1],"rows":[["Salary","45000.00","Monthly",1,"Salary","Yes",1]]},
            {"name":"Fixed costs","headers":["Bill","Amount (₹)","Due day","Repeats","Next due month","Type","ID"],"widths":[29,19,13,22,21,18,10],"currency":[1],"rows":[["Rent","12000.00",1,"Monthly","","Rent",1]]},
            {"name":"Goals","headers":["Goal","Target (₹)","Saved (₹)","Target month","Priority","Type","ID"],"widths":[29,19,19,18,13,23,10],"currency":[1,2],"rows":[["Manali","40000.00","5000.00","2027-06",1,"Trip",1]]},
            {"name":"Current cycle","headers":["Start","End","Actual income (₹)","Scheduled","Cycle","Bonus","Use savings","ID"],"widths":[16,16,23,16,13,17,17,10],"currency":[2],"rows":[["2026-11-01","2026-11-30","45000.00","2026-11-01","Full","","No",1]]},
            {"name":"Recent scans","headers":["Date","Payee","Amount (₹)","Status","Category","Bucket","ID"],"widths":[16,32,19,18,19,20,10],"currency":[2],"rows":[]},
            {"name":"Goal savings history","headers":["Date","Recorded","Goal","Type","Source","Change (₹)","Balance (₹)","Note","ID"],"widths":[16,16,26,16,16,19,19,30,10],"currency":[5,6],"rows":[["2026-11-15","2026-11-15","Manali","Contribution","Manual","-1000.00","4000.00","=SUM(A1)",2]]},
            {"name":"Available money checks","headers":["Date","Status","Scope","Reported (₹)","Unpaid bills (₹)","Saved in scope (₹)","Income state","Source","ID"],"widths":[16,14,18,19,19,19,16,14,10],"currency":[3,4,5],"rows":[["2026-11-15","Active","Bank plus cash","18000.00","12000.00","0.00","Received","Checkin",1]]}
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
        assertEquals(14, parts.size) // [Content_Types], _rels/.rels, workbook.xml.rels, workbook, styles, sharedStrings + 8 sheets
        assertEquals(8, parts.getValue("xl/workbook.xml").getElementsByTagName("sheet").length)
        val expenses = parts.getValue("xl/worksheets/sheet1.xml")
        assertEquals(2, expenses.getElementsByTagName("row").length) // 1 header + 1 data row
        val scans = parts.getValue("xl/worksheets/sheet6.xml")
        assertEquals(1, scans.getElementsByTagName("row").length) // header only
        val ledger = parts.getValue("xl/worksheets/sheet7.xml")
        val ledgerValues = (0 until ledger.getElementsByTagName("v").length).map { ledger.getElementsByTagName("v").item(it).textContent }
        assertTrue(ledgerValues.contains("-1000.00"))
        assertTrue(ledgerValues.contains("4000.00"))
        assertEquals(0, ledger.getElementsByTagName("f").length)
    }
}
