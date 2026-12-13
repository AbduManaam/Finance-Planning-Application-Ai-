package app.payplan.sms

import java.security.MessageDigest

/** One SMS as the phone received it. [sentAtMillis] is the SMSC time stamp. */
data class Sms(
    val sender: String,
    val body: String,
    val sentAtMillis: Long,
)

enum class Direction { Debit, Credit }

/** What kind of bank event the SMS reports (FR-31). */
enum class TxnKind {
    /** An ordinary spend or income. */
    Normal,

    /** Money back from a merchant: returns to the original bucket. */
    Refund,

    /** A payment that was reversed: cancels the original record. */
    Reversal,

    /** A payment that failed: cancels the matching record, if any. */
    Failed,
}

/** What kind of payment channel produced the bank SMS (FR-35). */
enum class SmsInstrument {
    Bank,
    /** ATM cash withdrawal: moves into the Cash Wallet rather than counting as spent. */
    Atm,
    /** Credit card swipe: counts on the swipe date. */
    CreditCard,
}

enum class SkipReason {
    UnknownSender,
    Promotional,
    Otp,
    OwnTransfer,
    NotATransaction,
}

/**
 * The parser's answer. None of the variants carries the SMS text: only the
 * fields FR-29 allows (amount, counterparty, account last 4 digits, hash).
 */
sealed interface SmsResult {
    val smsHash: String

    data class Transaction(
        val direction: Direction,
        val kind: TxnKind,
        val amountPaise: Long,
        val counterparty: String?,
        val accountLast4: String?,
        val sentAtMillis: Long,
        override val smsHash: String,
        val instrument: SmsInstrument = SmsInstrument.Bank,
    ) : SmsResult

    /** A known bank's money SMS in a format the rules cannot read (NFR-6). */
    data class Unsorted(
        val sentAtMillis: Long,
        override val smsHash: String,
    ) : SmsResult

    data class Skipped(
        val reason: SkipReason,
        override val smsHash: String,
    ) : SmsResult
}

/**
 * Reads Indian bank and UPI SMS on the phone (FR-27 to FR-31). Pure: the same
 * SMS and rules always give the same result. Money stays integer paise; the
 * amount text is read digit by digit, never through a floating-point number.
 */
class SmsParser(
    private val rules: SmsRules = SmsRules.DEFAULT,
) {
    private val otp = wordsRegex(rules.otpWords)
    private val promo = wordsRegex(rules.promoWords)
    private val debit = wordsRegex(rules.debitWords)
    private val credit = wordsRegex(rules.creditWords)
    private val refund = wordsRegex(rules.refundWords)
    private val reversal = wordsRegex(rules.reversalWords)
    private val failed = wordsRegex(rules.failedWords)
    private val ownTransfer = wordsRegex(rules.ownTransferWords)
    private val atm = wordsRegex(rules.atmWords)
    private val creditCard = wordsRegex(rules.creditCardWords)
    private val cardBill = wordsRegex(rules.cardBillWords)
    private val balance = Regex("""\b(?:${rules.balanceWords.joinToString("|") { Regex.escape(it) }})\b[^0-9]{0,24}$""")

    /**
     * Parses [sms]. [ownAccounts] holds the last 4 digits of the user's own
     * accounts; money moving to one of them is an own transfer (FR-31).
     */
    fun parse(
        sms: Sms,
        ownAccounts: Set<String> = emptySet(),
    ): SmsResult {
        val hash = hashOf(sms)
        val header = senderCore(sms.sender) ?: return SmsResult.Skipped(SkipReason.UnknownSender, hash)
        if (header.promotional) return SmsResult.Skipped(SkipReason.Promotional, hash)
        if (header.core !in rules.senders) return SmsResult.Skipped(SkipReason.UnknownSender, hash)

        val text = sms.body.lowercase().replace(WHITESPACE, " ")
        if (otp.containsMatchIn(text)) return SmsResult.Skipped(SkipReason.Otp, hash)

        val debitAt = debit.find(text)?.range?.first
        val creditAt = credit.find(text)?.range?.first
        val isRefund = refund.containsMatchIn(text)
        val isReversal = reversal.containsMatchIn(text)
        val isFailed = failed.containsMatchIn(text)
        if (debitAt == null && creditAt == null && !isRefund && !isReversal && !isFailed) {
            return SmsResult.Skipped(
                if (promo.containsMatchIn(text)) SkipReason.Promotional else SkipReason.NotATransaction,
                hash,
            )
        }
        // Adverts quote amounts and say "credited" too, but never name the
        // user's account or card.
        if (promo.containsMatchIn(text) && !ACCOUNT.containsMatchIn(text)) {
            return SmsResult.Skipped(SkipReason.Promotional, hash)
        }
        if (ownTransfer.containsMatchIn(text)) return SmsResult.Skipped(SkipReason.OwnTransfer, hash)
        if (!isRefund && !isReversal && !isFailed && isCardBillPayment(text)) {
            return SmsResult.Skipped(SkipReason.OwnTransfer, hash)
        }

        // No amount and no account: a notice ("your debit card will expire").
        val amount =
            amountIn(text)
                ?: return if (ACCOUNT.containsMatchIn(text)) {
                    SmsResult.Unsorted(sms.sentAtMillis, hash)
                } else {
                    SmsResult.Skipped(SkipReason.NotATransaction, hash)
                }
        val failedAt = failed.find(text)?.range?.first ?: Int.MAX_VALUE
        val reversalAt = reversal.find(text)?.range?.first ?: Int.MAX_VALUE
        val kind =
            when {
                // "failed ... will be reversed" is a failure; "reversed ...
                // for failed txn" is the money coming back.
                isFailed && failedAt < reversalAt -> TxnKind.Failed
                isReversal -> TxnKind.Reversal
                isRefund -> TxnKind.Refund
                else -> TxnKind.Normal
            }
        val direction =
            when {
                kind == TxnKind.Refund || kind == TxnKind.Reversal -> Direction.Credit
                kind == TxnKind.Failed -> Direction.Debit
                debitAt != null && (creditAt == null || debitAt < creditAt) -> Direction.Debit
                creditAt != null -> Direction.Credit
                else -> return SmsResult.Unsorted(sms.sentAtMillis, hash)
            }
        val accounts = ACCOUNT.findAll(text).map { it.groupValues[1].takeLast(4) }.toList()
        val own = accounts.firstOrNull()
        if (accounts.drop(1).any { it in ownAccounts && it != own }) {
            return SmsResult.Skipped(SkipReason.OwnTransfer, hash)
        }
        val instrument =
            when {
                direction == Direction.Debit && kind == TxnKind.Normal && atm.containsMatchIn(text) -> SmsInstrument.Atm
                creditCard.containsMatchIn(text) -> SmsInstrument.CreditCard
                else -> SmsInstrument.Bank
            }
        return SmsResult.Transaction(
            direction = direction,
            kind = kind,
            amountPaise = amount,
            counterparty = counterparty(sms.body, direction),
            accountLast4 = own,
            sentAtMillis = sms.sentAtMillis,
            smsHash = hash,
            instrument = instrument,
        )
    }

    private fun isCardBillPayment(text: String): Boolean =
        cardBill.containsMatchIn(text) ||
            (creditCard.containsMatchIn(text) && CARD_BILL_ACTION.containsMatchIn(text))

    /** The first amount that is not a balance or a limit, in paise. */
    private fun amountIn(text: String): Long? =
        (AMOUNT.findAll(text) + VERB_AMOUNT.findAll(text))
            .filterNot { balance.containsMatchIn(text.substring(maxOf(0, it.range.first - 30), it.range.first)) }
            .firstNotNullOfOrNull { toPaise(it.groupValues[1]) }

    private data class Header(
        val core: String,
        val promotional: Boolean,
    )

    companion object {
        /** The engine's limit (engine/money.go MaxAmount). */
        const val MAX_AMOUNT_PAISE = 1_000_000_000_000_000L
        const val MAX_COUNTERPARTY = 40

        private val WHITESPACE = Regex("""\s+""")
        private val AMOUNT = Regex("""(?:rs[.:]?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]+)?)""")
        // SBI writes "debited by 500.0" with no currency.
        private val VERB_AMOUNT = Regex("""(?:debited|credited)\s+(?:by|with|for)\s+([0-9][0-9,]*(?:\.[0-9]+)?)""")
        private val ACCOUNT =
            Regex("""(?<![a-z])(?:a/c|ac|acct|account|card)(?:\s*no\.?)?\s*(?:ending\s*(?:with\s*)?)?[\s:]*[*xX.]*\s*(\d{3,6})\b""")

        // DLT headers look like "VM-HDFCBK" or "AD-HDFCBK-S"; the suffix -P
        // marks a promotional message (TRAI, 2024). Long numbers are people.
        private val HEADER = Regex("""^(?:[a-z]{2}-)?([a-z0-9]{6})(?:-([a-z]))?$""")

        private val VPA = Regex("""(?<![\w.])([a-z0-9][a-z0-9._-]+@[a-z]{2,})(?![\w@])""", RegexOption.IGNORE_CASE)
        private val PAYEE_CREDITED = Regex(""";\s*([A-Za-z][A-Za-z0-9 .&'-]{1,40}?)\s+credited\b""")
        private val SENTENCE_GLUE = Regex("""\.(?=[A-Z])""")
        private val CARD_BILL_ACTION = Regex("""\b(?:bill|bill payment|payment towards|payment received towards)\b""")
        private val DEBIT_MARKERS = setOf("to", "at", "towards", "on")
        private val CREDIT_MARKERS = setOf("from", "by")
        private val HONORIFICS = setOf("mr", "mrs", "ms", "shri", "smt", "m/s")
        private val STOPS =
            setOf(
                "on", "ref", "refno", "upi", "avl", "bal", "via", "info", "not", "if", "is", "was", "has", "been",
                "for", "from", "to", "thru", "through", "credited", "debited", "with", "using", "dt", "and", "of",
                "in", "by", "at", "towards", "date",
            )
        private val NOT_A_NAME = setOf("atm", "neft", "imps", "rtgs", "upi", "nach", "your", "a/c", "ac", "account", "card", "bank", "mob", "the", "self")
        private const val MAX_NAME_WORDS = 5

        fun hashOf(sms: Sms): String {
            val digest = MessageDigest.getInstance("SHA-256")
            val bytes = digest.digest("${sms.sender.trim().uppercase()}\n${sms.sentAtMillis}\n${sms.body}".toByteArray(Charsets.UTF_8))
            return bytes.joinToString("") { "%02x".format(it) }
        }

        private fun senderCore(sender: String): Header? {
            val m = HEADER.matchEntire(sender.trim().lowercase()) ?: return null
            return Header(m.groupValues[1], m.groupValues[2] == "p")
        }

        /** "1,234.5" → 123450. Null when malformed or above the engine limit. */
        internal fun toPaise(text: String): Long? {
            val clean = text.replace(",", "").trimEnd('.')
            val parts = clean.split('.')
            if (parts.size > 2 || parts[0].isEmpty() || parts[0].length > 16) return null
            val rupees = parts[0].toLongOrNull() ?: return null
            val fraction = parts.getOrNull(1) ?: ""
            if (fraction.length > 2) return null
            val paise = (fraction + "00").take(2).toLong()
            val total = rupees * 100 + paise
            return total.takeIf { it in 1..MAX_AMOUNT_PAISE }
        }

        /**
         * The merchant or person: a UPI ID if there is one, otherwise the
         * words after "to"/"at" (debits) or "from"/"by" (credits).
         */
        private fun counterparty(
            body: String,
            direction: Direction,
        ): String? {
            VPA.find(body)?.let { return it.groupValues[1].take(MAX_COUNTERPARTY) }
            if (direction == Direction.Debit) {
                PAYEE_CREDITED.find(body)?.let { return it.groupValues[1].trim().take(MAX_COUNTERPARTY) }
            }
            val markers = if (direction == Direction.Debit) DEBIT_MARKERS else CREDIT_MARKERS
            val tokens = SENTENCE_GLUE.replace(body, ". ").split(WHITESPACE).filter { it.isNotEmpty() }
            for (i in tokens.indices) {
                val word = tokens[i].lowercase().trimStart('-')
                val glued = word.startsWith("cr-") && direction == Direction.Credit
                if (word !in markers && !glued) continue
                val first = if (glued) listOf(tokens[i].trimStart('-').substring(3)) else emptyList()
                nameFrom(first + tokens.drop(i + 1))?.let { return it.take(MAX_COUNTERPARTY) }
            }
            return null
        }

        private fun nameFrom(tokens: List<String>): String? {
            val words = mutableListOf<String>()
            for (raw in tokens) {
                val clean = raw.trimEnd('.', ',', ';', ':', ')').trimStart('(')
                val lower = clean.lowercase()
                if (words.isEmpty() && lower.trimEnd('.') in HONORIFICS) continue
                if (clean.isEmpty() || lower in STOPS || clean.any(Char::isDigit) || '/' in clean || ':' in clean) break
                words += clean
                if (raw.last() in ".,;:)" || words.size == MAX_NAME_WORDS) break
            }
            if (words.isEmpty() || words.any { it.lowercase() in NOT_A_NAME }) return null
            return words.joinToString(" ")
        }

        private fun wordsRegex(words: List<String>): Regex =
            Regex("""(?<![a-z])(?:${words.joinToString("|") { Regex.escape(it.trim()) }})(?![a-z])""")
    }
}
