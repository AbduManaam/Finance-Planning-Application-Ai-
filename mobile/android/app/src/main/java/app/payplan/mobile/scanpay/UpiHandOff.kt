package app.payplan.mobile.scanpay

/**
 * The checks around the UPI hand-off (FR-69), kept free of Android types so
 * they run as JVM unit tests. JavaScript builds the link; this side refuses
 * anything that is not a plain `upi://pay` link, so the bridge can never be
 * used to open another app or page.
 */
object UpiHandOff {
    const val MAX_LENGTH = 1_000

    /** True for `upi://pay?…` with a payee address and no control characters. */
    fun isPayLink(uri: String): Boolean {
        if (uri.length > MAX_LENGTH || uri.any { it.isISOControl() || it.isWhitespace() }) return false
        if (!uri.startsWith("upi://pay?", ignoreCase = true)) return false
        return query(uri).any { (k, v) -> k.equals("pa", ignoreCase = true) && v.contains('@') }
    }

    /**
     * What the UPI app said, from its `response` extra
     * ("txnId=…&responseCode=00&Status=SUCCESS&txnRef=…"). Only the status is
     * kept: the transaction IDs are not needed and are not passed on.
     */
    fun status(response: String?): String {
        val value =
            response
                ?.let { r -> query("?$r").firstOrNull { (k, _) -> k.equals("status", ignoreCase = true) }?.second }
                ?.lowercase()
        return when (value) {
            "success" -> STATUS_SUCCESS
            "failure", "failed" -> STATUS_FAILURE
            "submitted", "pending" -> STATUS_SUBMITTED
            else -> STATUS_UNKNOWN
        }
    }

    private fun query(uri: String): List<Pair<String, String>> =
        uri
            .substringAfter('?', "")
            .split('&')
            .filter { it.isNotEmpty() }
            .map { it.substringBefore('=') to it.substringAfter('=', "") }

    const val STATUS_SUCCESS = "success"
    const val STATUS_FAILURE = "failure"
    const val STATUS_SUBMITTED = "submitted"
    const val STATUS_UNKNOWN = "unknown"
    const val STATUS_NO_APP = "no_app"
}
