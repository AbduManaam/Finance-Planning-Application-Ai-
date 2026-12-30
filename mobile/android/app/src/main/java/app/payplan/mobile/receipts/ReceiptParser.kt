package app.payplan.mobile.receipts

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeFormatterBuilder
import java.time.format.ResolverStyle
import java.util.Locale
import kotlin.math.abs

internal data class Word(val text: String, val left: Int, val centerY: Int, val height: Int)

internal data class ReceiptLine(
    val name: String,
    val totalPricePaise: Long,
    val quantity: String? = null,
    val unitPricePaise: Long? = null,
)

internal data class ReceiptDraft(
    val kind: String = "unknown",
    val title: String? = null,
    val category: String? = null,
    val merchant: String? = null,
    val date: String? = null,
    val items: List<ReceiptLine> = emptyList(),
    val taxes: List<ReceiptLine> = emptyList(),
    val totalPaise: Long? = null,
    val mismatch: Boolean = false,
)

/** Only values observed in the image become suggestions. Arithmetic can veto a total, never supply it. */
internal object ReceiptParser {
    private const val MONEY = """(?:₹\s*|Rs\.?\s*|INR\s*)?(\d{1,13}|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.(\d{1,2}))?"""
    private val price = Regex("^$MONEY$", RegexOption.IGNORE_CASE)
    private val lastPrice = Regex("""(?:^|\s|:|=)($MONEY)\s*$""", RegexOption.IGNORE_CASE)
    private val total = Regex("""^(?:(?:eat[\s-]*in|take[\s-]*away|bill|invoice|final|order|balance)\s+)?(grand\s*total|net\s*(?:total|amount|payable)|total\s*(?:amount|payable)?|amount\s*(?:due|payable|to pay)|payable)\s*[:=\-]?\s*$""", RegexOption.IGNORE_CASE)
    private val tax = Regex("""^(CGST|SGST|IGST|GST|VAT|service\s+charge)\b(?:\s*[@:(]?\s*\d+(?:\.\d+)?\s*%?\)?)?\s*:?$""", RegexOption.IGNORE_CASE)
    private val skip = Regex("""\b(?:invoice|bill|receipt|memo|GSTIN|phone|mobile|tel|cash|credit|card|UPI|payment|paid|balance|round|discount|savings?|change|refund|return|items?|qty|price|amount|total|subtotal|tax|date|time|MRP|HSN|rate|service|CGST|SGST|IGST|GST|VAT|quantity|tendered|loyalty|points?|due|taxable|order|crew|reg|number|sub[\s-]*total|eat[\s-]*in|payable|description|serial|txn|ref|takeaway)\b""", RegexOption.IGNORE_CASE)
    private val address = Regex("""\b(?:road|street|lane|junction|pin|district|pincode|address|www|email|near|opposite|shop no|kerala|india|floor|building|branch|counter|customer|cashier|surve[y]?|plot|thank|welcome|visit|fssai)\b|[@:/]|\d{4}""", RegexOption.IGNORE_CASE)
    private val billSignal = Regex("""\b(?:tax invoice|invoice|receipt|cash memo|GSTIN|qty|quantity|sub[\s-]*total|CGST|SGST|IGST|grand total|net amount|amount due|amount payable|bill no|bill date|total payable)\b""", RegexOption.IGNORE_CASE)
    private val dateToken = Regex("""\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2})|\d{1,2} [A-Za-z]{3} \d{4})\b""")
    private val dates = listOf("uuuu-MM-dd", "d-M-uuuu", "d-M-uu", "d MMM uuuu").map {
        DateTimeFormatterBuilder().parseCaseInsensitive().appendPattern(it).toFormatter(Locale.ENGLISH)
            .withResolverStyle(ResolverStyle.STRICT)
    }
    private val quantity = Regex("""^\d{1,5}(?:\.\d{1,3})?$""")
    private val labels = mapOf(
        "mouse" to "shopping", "computer mouse" to "shopping", "computer" to "shopping",
        "computer keyboard" to "shopping", "desktop computer" to "shopping", "keyboard" to "shopping",
        "cellular telephone" to "shopping", "smartphone" to "shopping", "headphone" to "shopping",
        "loudspeaker" to "shopping", "monitor" to "shopping", "printer" to "shopping",
        "remote control" to "shopping", "television" to "shopping", "camera" to "shopping",
        "backpack" to "travel", "running shoe" to "shopping", "sneaker" to "shopping",
        "banana" to "food", "orange" to "food", "pizza" to "food", "hamburger" to "food",
        "water bottle" to "other", "coffee mug" to "other", "electric fan" to "shopping",
        "electricity" to "bills", "groceries" to "food", "food" to "food", "fruit" to "food", "coffee" to "food", "vegetable" to "food",
        "bread" to "food", "drink" to "food", "milk" to "food", "snack" to "food",
        "medicine" to "health", "drug" to "health", "luggage" to "travel", "suitcase" to "travel",
        "shoe" to "shopping", "shoes" to "shopping", "clothing" to "shopping", "bag" to "shopping",
        "electronics" to "shopping", "laptop" to "shopping", "mobile phone" to "shopping",
        "watch" to "shopping", "bottle" to "other", "cup" to "other", "tableware" to "other",
        "furniture" to "shopping", "toy" to "shopping", "book" to "shopping", "mug" to "other",
    )

    // Some Play Services versions provide only a class index. These IDs come from
    // labels_without_background.txt embedded in the pinned EfficientNet-Lite0 model.
    private val indexedLabels = mapOf(
        414 to "backpack",
        487 to "cellular telephone",
        504 to "coffee mug",
        508 to "computer keyboard",
        527 to "desktop computer",
        545 to "electric fan",
        620 to "laptop",
        632 to "loudspeaker",
        664 to "monitor",
        673 to "mouse",
        742 to "printer",
        761 to "remote control",
        770 to "running shoe",
        851 to "television",
        898 to "water bottle",
        950 to "orange",
        954 to "banana",
        963 to "pizza",
        968 to "cup",
    )

    fun modelLabel(index: Int, text: String): String = text.ifBlank { indexedLabels[index].orEmpty() }

    fun product(candidates: List<Pair<String, Float>>): ReceiptDraft {
        val label = candidates.filter { it.second >= 0.70f && it.first.lowercase(Locale.ROOT) in labels }
            .maxByOrNull { it.second }?.first ?: return ReceiptDraft()
        val key = label.lowercase(Locale.ROOT)
        val title = when (key) {
            "mouse" -> "Computer mouse"
            "cellular telephone" -> "Mobile phone"
            else -> label.replaceFirstChar { it.uppercaseChar() }
        }
        return ReceiptDraft(kind = "product", title = title, category = labels[key])
    }

    private fun paise(text: String): Long? {
        val match = price.matchEntire(text) ?: return null
        val whole = match.groupValues[1].replace(",", "")
        if (whole.length > 11) return null
        return whole.toLong() * 100 + match.groupValues[2].padEnd(2, '0').toLong()
    }

    private fun readDate(value: String): String? {
        val clean = value.replace('/', '-').replace('.', '-')
        return dates.firstNotNullOfOrNull {
            runCatching { LocalDate.parse(clean, it) }.getOrNull()?.takeIf { day -> day.year in 2000..2099 }
        }?.toString()
    }

    // OCR often returns columns as independent blocks. Rebuild the horizontal rows first.
    fun rows(words: List<Word>): List<String> {
        val rows = mutableListOf<MutableList<Word>>()
        for (w in words.sortedBy { it.centerY }) {
            val row = rows.lastOrNull()
            val anchor = row?.firstOrNull()
            if (anchor == null || abs(anchor.centerY - w.centerY) > minOf(anchor.height, w.height) / 2) {
                rows.add(mutableListOf(w))
            } else {
                row.add(w)
            }
        }
        return rows.map { row -> row.sortedBy { it.left }.joinToString(" ") { it.text.trim() }.trim() }
    }

    private fun item(prefix: String, amount: Long, hasQty: Boolean, hasRate: Boolean): ReceiptLine? {
        if (skip.containsMatchIn(prefix) || dateToken.containsMatchIn(prefix) || prefix.contains('%')) return null
        val fields = prefix.split(' ').filter { it.isNotBlank() }.toMutableList()
        var rate: Long? = null
        var qty: String? = null
        // A missing rate could turn a quantity into a unit price.
        val completeColumns = !hasQty || (fields.size >= 3 && quantity.matches(fields[fields.lastIndex - 1]))
        if (hasRate && completeColumns && fields.size > 1) {
            rate = paise(fields.last())
            if (rate != null) fields.removeAt(fields.lastIndex)
        }
        if (hasQty && (!hasRate || rate != null) && fields.size > 1 && quantity.matches(fields.last())) {
            qty = fields.removeAt(fields.lastIndex).takeIf { it.any { ch -> ch in '1'..'9' } }
        }
        if (hasQty && qty == null && !hasRate && fields.size > 1 && quantity.matches(fields.first())) {
            qty = fields.removeAt(0).takeIf { it.any { ch -> ch in '1'..'9' } }
        }
        val name = fields.joinToString(" ").removeSuffix(":").trim()
        if (name.length !in 2..80 || name.none(Char::isLetter) || address.containsMatchIn(name)) return null
        if (qty != null && rate != null &&
            (qty.toBigDecimal() * rate.toBigDecimal()).compareTo(amount.toBigDecimal()) != 0
        ) {
            return ReceiptLine(name, amount)
        }
        return ReceiptLine(name, amount, qty, rate)
    }

    fun parse(words: List<Word>): ReceiptDraft {
        val lines = mutableListOf<String>()
        for (raw in rows(words)) {
            val line = raw.trim().removeSuffix("/-").trim()
                .replace(Regex("""(?<=\d)\s*\.\s*(?=\d{2}$)"""), ".")
                .replace(Regex("""(?i)\s+(?:INR|Rs\.?|₹)$"""), "")
                .replace(Regex("""(?i)\b(grand total|total|amount due|net amount)\s*[:=]\s*"""), "$1 ")
                .replace(Regex("""(?i)\b(grand total|total|amount due|net amount)\s*[-]\s+(?=₹|Rs)"""), "$1 ")
            if (line.isEmpty()) continue
            // Some layouts print the label and amount on consecutive lines.
            if (lines.isNotEmpty() && total.matches(lines.last()) && price.matches(line) &&
                (line.contains('.') || line.contains('₹') || line.startsWith("Rs", true))
            ) {
                lines[lines.lastIndex] += " $line"
            } else {
                lines.add(line)
            }
        }
        if (lines.isEmpty()) return ReceiptDraft()
        val amounts = lines.mapIndexedNotNull { i, line ->
            if (line.contains("�")) return@mapIndexedNotNull null
            val found = lastPrice.find(line) ?: return@mapIndexedNotNull null
            val prefix = line.substring(0, found.range.first).trim()
            val amount = paise(found.groupValues[1]) ?: return@mapIndexedNotNull null
            Triple(i, prefix, amount)
        }
        val totals = amounts.filter { total.matches(it.second) }
        val signal = lines.any(billSignal::containsMatchIn)
        val pricedRows = amounts.count { (i, prefix, _) ->
            prefix.any(Char::isLetter) && !skip.containsMatchIn(prefix) &&
                Regex("""\.\d{2}$|₹|\bINR\b|\bRs\.?""", RegexOption.IGNORE_CASE).containsMatchIn(lines[i])
        }
        val date = lines.filterNot { Regex("""(?i)\b(?:exp|expiry|mfg|due)\b""").containsMatchIn(it) }
            .flatMap { dateToken.findAll(it).mapNotNull { m -> readDate(m.value) } }.distinct().singleOrNull()
        if (!signal && totals.isEmpty() && pricedRows < 2 && !(date != null && pricedRows > 0)) {
            return ReceiptDraft()
        }
        val firstPriced = amounts.firstOrNull()?.first ?: lines.size
        val merchant = lines.take(minOf(6, firstPriced)).firstOrNull {
            !it.contains("�") && it.length in 3..40 && it.count(Char::isLetter) >= 3 && !address.containsMatchIn(it) &&
                !skip.containsMatchIn(it) && !dateToken.containsMatchIn(it) && it.none(Char::isDigit)
        }
        val header = lines.indexOfFirst { Regex("""(?i)\b(?:qty|quantity|rate|unit price|description|item|particulars)\b""").containsMatchIn(it) }
        val columns = lines.getOrNull(header).orEmpty()
        val hasQty = Regex("""(?i)\b(?:qty|quantity)\b""").containsMatchIn(columns)
        val hasRate = Regex("""(?i)\b(?:rate|unit price|price)\b""").containsMatchIn(columns)
        val taxes = amounts.filter { tax.matches(it.second) }.map { ReceiptLine(it.second, it.third) }
        val end = totals.firstOrNull()?.first ?: lines.size
        val items = amounts.filter { (i, _, _) -> i > header && i < end }
            .mapNotNull { (_, prefix, amount) -> item(prefix, amount, hasQty, hasRate) }
        val preferred = totals.groupBy { (_, label, _) ->
            when {
                label.startsWith("grand", true) -> 3
                label.startsWith("total", true) -> 1
                else -> 2
            }
        }.maxByOrNull { it.key }?.value.orEmpty().map { it.third }.distinct()
        val printed = preferred.singleOrNull()?.takeIf {
            it > 0 && (signal || date != null || pricedRows > 0 || (lines.size >= 4 && amounts.size >= 2))
        }
        val limited = items.size > 100 || taxes.size > 12
        val mismatch = limited || preferred.size > 1 || (items.isNotEmpty() && printed != null &&
            printed != items.sumOf { it.totalPricePaise } + taxes.sumOf { it.totalPricePaise })
        return ReceiptDraft(
            kind = "receipt", title = merchant, merchant = merchant, date = date,
            items = items.take(100), taxes = taxes.take(12), totalPaise = printed?.takeUnless { mismatch }, mismatch = mismatch,
        )
    }
}
