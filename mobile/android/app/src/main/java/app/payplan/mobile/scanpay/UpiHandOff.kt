package app.payplan.mobile.scanpay

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction
import java.nio.charset.StandardCharsets

/**
 * The checks around the UPI hand-off (FR-69), kept free of Android types so
 * they run as JVM unit tests. JavaScript builds the link; this side refuses
 * anything that is not a plain, unambiguous `upi://pay` link, so the bridge
 * can never be used to smuggle conflicting recipients, amounts, currencies, or
 * unexpected URL fragments.
 */
object UpiHandOff {
    const val MAX_LENGTH = 1_000
    private const val PREFIX = "upi://pay?"

    private val VPA_REGEX =
        Regex("^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*$")

    private val AMOUNT_REGEX = Regex("^(\\d{1,9})(?:\\.(\\d{1,2}))?$")

    private val CRITICAL_KEYS =
        setOf("pa", "am", "cu", "pn", "mc", "tr", "tn", "mam", "mode", "orgid", "sign", "url", "tid")

    /**
     * True for `upi://pay?…` with a unique valid `pa`, optional positive `am`,
     * optional `INR` currency `cu`, no duplicate/encoded critical params, no `#`
     * URL fragments, and no control characters or whitespace.
     */
    fun isPayLink(uri: String): Boolean {
        if (uri.length > MAX_LENGTH || uri.any { it.isISOControl() || it.isWhitespace() }) return false
        if (!uri.startsWith(PREFIX, ignoreCase = true)) return false
        if (uri.contains('#') || uri.indexOf('?', PREFIX.length) >= 0) return false
        val pairs = strictParams(uri.substring(PREFIX.length)) ?: return false
        val pa = pairs.firstOrNull { (k, _) -> k == "pa" }?.second?.trim() ?: return false
        if (!isValidVpa(pa)) return false
        val cu = pairs.firstOrNull { (k, _) -> k == "cu" }?.second
        if (cu != null && !cu.trim().equals("INR", ignoreCase = true)) return false
        val am = pairs.firstOrNull { (k, _) -> k == "am" }?.second
        if (!am.isNullOrEmpty() && !isValidAmount(am)) return false
        return true
    }

    private fun isValidVpa(pa: String): Boolean =
        pa.length <= 254 && !pa.contains("..") && VPA_REGEX.matches(pa)

    private fun isValidAmount(am: String): Boolean {
        val m = AMOUNT_REGEX.matchEntire(am.trim()) ?: return false
        val whole = m.groupValues[1]
        val frac = m.groupValues[2].padEnd(2, '0')
        val paise = (whole + frac).toLongOrNull() ?: return false
        return paise > 0L
    }

    private fun strictParams(queryStr: String): List<Pair<String, String>>? {
        val out = mutableListOf<Pair<String, String>>()
        val seenCritical = hashSetOf<String>()
        for (part in queryStr.split('&')) {
            if (part.isEmpty()) continue
            val at = part.indexOf('=')
            val rawKey = if (at < 0) part else part.substring(0, at)
            val rawVal = if (at < 0) "" else part.substring(at + 1)
            val key = percentDecode(rawKey, plusAsSpace = false)?.lowercase() ?: return null
            val value = percentDecode(rawVal, plusAsSpace = true) ?: return null
            if (key in CRITICAL_KEYS) {
                if (rawKey.contains('%') || !seenCritical.add(key)) {
                    return null
                }
            }
            out += key to value
        }
        return out
    }

    private fun percentDecode(
        raw: String,
        plusAsSpace: Boolean,
    ): String? {
        val bytes = ByteArrayOutputStream(raw.length)
        var i = 0
        while (i < raw.length) {
            val c = raw[i]
            when {
                c == '%' -> {
                    if (i + 2 >= raw.length) return null
                    val hi = raw[i + 1].digitToIntOrNull(16) ?: return null
                    val lo = raw[i + 2].digitToIntOrNull(16) ?: return null
                    bytes.write((hi shl 4) or lo)
                    i += 3
                }
                plusAsSpace && c == '+' -> {
                    bytes.write(' '.code)
                    i += 1
                }
                c.code < 0x80 -> {
                    bytes.write(c.code)
                    i += 1
                }
                else -> {
                    val utf8 = c.toString().toByteArray(StandardCharsets.UTF_8)
                    bytes.write(utf8, 0, utf8.size)
                    i += 1
                }
            }
        }
        return try {
            StandardCharsets.UTF_8
                .newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(bytes.toByteArray()))
                .toString()
        } catch (_: Exception) {
            null
        }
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
