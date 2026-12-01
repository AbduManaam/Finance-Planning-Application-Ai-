package app.payplan.core.data.auth

/** An Indian mobile number in E.164 form (`+91` and 10 digits starting 6–9). */
@JvmInline
value class PhoneNumber private constructor(
    val e164: String,
) {
    /** For display: only the last four digits are shown. */
    fun masked(): String = "+91 ••••••${e164.takeLast(VISIBLE_DIGITS)}"

    override fun toString(): String = masked()

    companion object {
        private const val VISIBLE_DIGITS = 4
        private const val LOCAL_DIGITS = 10
        private val indianMobile = Regex("[6-9][0-9]{9}")

        /**
         * Accepts what people type: spaces and dashes, and an optional `+91`,
         * `91` or `0` before the 10 digits. Null if it is not an Indian mobile
         * number; any other `+` country code is rejected.
         */
        fun parseIndian(input: String): PhoneNumber? {
            val compact = input.filterNot { it == ' ' || it == '-' }
            val digits = compact.removePrefix("+")
            val hasIndiaCode = digits.length == LOCAL_DIGITS + 2 && digits.startsWith("91")
            val local =
                when {
                    hasIndiaCode -> digits.drop(2)
                    compact.startsWith("+") -> return null // another country code
                    digits.length == LOCAL_DIGITS + 1 && digits.startsWith("0") -> digits.drop(1)
                    else -> digits
                }
            return if (indianMobile.matches(local)) PhoneNumber("+91$local") else null
        }

        /** Rebuilds a number read back from storage. */
        fun fromE164(e164: String): PhoneNumber? = parseIndian(e164)
    }
}
