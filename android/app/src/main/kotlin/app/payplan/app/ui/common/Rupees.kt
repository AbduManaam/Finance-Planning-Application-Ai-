package app.payplan.app.ui.common

import java.text.NumberFormat
import java.util.Locale

/**
 * Money on screen. The app stores integer paise (CLAUDE.md); people type and
 * read whole rupees with Indian digit grouping (₹1,00,000), in every app language.
 */
object Rupees {
    private const val PAISE_PER_RUPEE = 100L

    /** Enough for ₹999 crore; longer input is cut, never wrapped around. */
    const val MAX_DIGITS = 10

    private val indian =
        Locale
            .Builder()
            .setLanguage("en")
            .setRegion("IN")
            .build()

    /** Keeps only digits, at most [MAX_DIGITS], without leading zeros (except a lone 0). */
    fun cleanInput(text: String): String =
        text
            .filter { it in '0'..'9' }
            .take(MAX_DIGITS)
            .trimStart('0')
            .ifEmpty { if (text.any { it == '0' }) "0" else "" }

    /** Paise for a whole-rupee input, or null when empty. */
    fun parse(text: String): Long? = cleanInput(text).toLongOrNull()?.times(PAISE_PER_RUPEE)

    /** Whole rupees for an input field (paise below a rupee are not entered by hand). */
    fun toInput(paise: Long): String = (paise / PAISE_PER_RUPEE).toString()

    /** "₹45,000" or "₹1,00,000". Paise are shown only when there are some. */
    fun format(paise: Long): String {
        val format = NumberFormat.getNumberInstance(indian)
        val hasPaise = paise % PAISE_PER_RUPEE != 0L
        format.minimumFractionDigits = if (hasPaise) 2 else 0
        format.maximumFractionDigits = if (hasPaise) 2 else 0
        val rupees = java.math.BigDecimal.valueOf(paise, 2)
        return "₹" + format.format(rupees)
    }
}
