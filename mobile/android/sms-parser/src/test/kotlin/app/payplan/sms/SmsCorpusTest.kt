package app.payplan.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * NFR-6: the parser reads the corpus correctly. The corpus is synthetic, so
 * every line must pass; the 98% bar is the floor for real messages.
 */
class SmsCorpusTest {
    private val parser = SmsParser()

    private data class Case(
        val line: Int,
        val sender: String,
        val expected: String,
        val body: String,
    )

    private fun corpus(): List<Case> {
        val text = javaClass.getResource("/sms-corpus.txt")!!.readText()
        return text
            .lines()
            .mapIndexedNotNull { i, raw ->
                if (raw.isBlank() || raw.startsWith("#")) return@mapIndexedNotNull null
                val parts = raw.split(" | ", limit = 3)
                require(parts.size == 3) { "corpus line ${i + 1} is malformed" }
                Case(i + 1, parts[0].trim(), parts[1].trim(), parts[2])
            }
    }

    private fun describe(result: SmsResult): String =
        when (result) {
            is SmsResult.Skipped -> "SKIP ${result.reason}"
            is SmsResult.Unsorted -> "UNSORTED"
            is SmsResult.Transaction ->
                listOf(
                    result.direction.name.uppercase(),
                    result.amountPaise.toString(),
                    result.kind.name,
                    result.counterparty ?: "-",
                    result.accountLast4 ?: "-",
                ).joinToString(" ")
        }

    @Test
    fun everyCorpusMessageParsesAsExpected() {
        val cases = corpus()
        assertTrue("corpus is too small", cases.size >= 50)
        val failures =
            cases.mapNotNull { c ->
                val got = describe(parser.parse(Sms(c.sender, c.body, 1_765_350_000_000L), ownAccounts = setOf("5678")))
                if (got == c.expected) null else "line ${c.line}: expected <${c.expected}> got <$got>"
            }
        val accuracy = (cases.size - failures.size) * 100 / cases.size
        assertEquals("accuracy $accuracy%\n" + failures.joinToString("\n"), emptyList<String>(), failures)
    }
}
