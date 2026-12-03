package app.payplan.app.ui.common

/**
 * Money on screen. The app stores integer paise (CLAUDE.md); people type and
 * read whole rupees with Indian digit grouping (₹1,00,000), in every app language.
 */
object Rupees {
    private const val PAISE_PER_RUPEE = 100L

    /** Enough for ₹999 crore; longer input is cut, never wrapped around. */
    const val MAX_DIGITS = 10

    /** Keeps only digits, at most [MAX_DIGITS], without leading zeros (except a lone 0). */
    fun cleanInput(text: String): String {
        val digits = text.filter { it in '0'..'9' }
        // Leading zeros first, then the limit: zeros must not use up the digits.
        return digits.trimStart('0').take(MAX_DIGITS).ifEmpty { if (digits.isNotEmpty()) "0" else "" }
    }

    /** Paise for a whole-rupee input, or null when empty. */
    fun parse(text: String): Long? = cleanInput(text).toLongOrNull()?.times(PAISE_PER_RUPEE)

    /** Whole rupees for an input field (paise below a rupee are not entered by hand). */
    fun toInput(paise: Long): String = (paise / PAISE_PER_RUPEE).toString()

    /**
     * "₹45,000" or "₹1,00,000"; paise only when there are some ("₹123.45").
     * Integer arithmetic only: no floats or BigDecimal in money paths (CLAUDE.md).
     * Grouping is done here, not by `NumberFormat`: the JDK cannot group in
     * lakhs (it gave 100,000), while Android's ICU can. The same rule on every
     * platform keeps tests and phones in agreement.
     */
    fun format(paise: Long): String {
        val sign = if (paise < 0) "-" else ""
        val rupees = Math.absExact(paise) / PAISE_PER_RUPEE
        val rest = Math.absExact(paise) % PAISE_PER_RUPEE
        val whole = groupIndian(rupees.toString())
        val fraction = if (rest == 0L) "" else "." + rest.toString().padStart(2, '0')
        return "$sign₹$whole$fraction"
    }

    /** Last three digits, then pairs: 1234567 → 12,34,567. */
    private fun groupIndian(digits: String): String {
        if (digits.length <= LAST_GROUP) return digits
        val head = digits.dropLast(LAST_GROUP)
        val pairs =
            head
                .reversed()
                .chunked(2)
                .joinToString(",")
                .reversed()
        return pairs + "," + digits.takeLast(LAST_GROUP)
    }

    private const val LAST_GROUP = 3
}
