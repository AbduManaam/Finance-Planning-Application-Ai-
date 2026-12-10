package app.payplan.mobile.sms

/**
 * "₹1,23,456.50" for notifications, in Indian digit grouping. Formatting
 * only: the paise are split into rupees and paise for display, never added
 * to anything.
 */
internal object RupeeText {
    fun of(paise: Long): String {
        require(paise >= 0) { "amounts in notifications are never negative" }
        val rupees = (paise / 100).toString()
        val rest = paise % 100
        val grouped =
            if (rupees.length <= 3) {
                rupees
            } else {
                val head = rupees.dropLast(3)
                head.reversed().chunked(2).joinToString(",").reversed() + "," + rupees.takeLast(3)
            }
        return if (rest == 0L) "₹$grouped" else "₹$grouped.${rest.toString().padStart(2, '0')}"
    }
}
