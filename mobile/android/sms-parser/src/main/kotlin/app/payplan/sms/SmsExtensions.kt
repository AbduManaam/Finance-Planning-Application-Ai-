package app.payplan.sms

/** Additive supplier formats only. Never replace a result or reinterpret a protected skip. */
class SmsExtensions(
    formats: List<String> = emptyList(),
) {
    private val builtin = SmsParser()
    private val triggers = mutableMapOf<String, List<Pair<Regex, Direction>>>()
    private val extra: Map<String, SmsParser> =
        formats.also { require(it.size <= 32) }.map { row ->
            val parts = row.trim().lowercase().split('|')
            require(parts.size == 3 && HEADER.matches(parts[0]) && PHRASE.matches(parts[2]))
            require(parts[1] == "debit" || parts[1] == "credit")
            parts
        }.groupBy { it[0] }.mapValues { (sender, rows) ->
            val base = SmsRules.DEFAULT
            val debit = rows.filter { it[1] == "debit" }.map { it[2] }
            val credit = rows.filter { it[1] == "credit" }.map { it[2] }
            require(debit.none { it in credit || it in base.creditWords })
            require(credit.none { it in base.debitWords })
            triggers[sender] = rows.map {
                phrase(it[2]) to if (it[1] == "debit") Direction.Debit else Direction.Credit
            }
            SmsParser(
                base.copy(
                    senders = setOf(sender),
                    debitWords = base.debitWords + debit,
                    creditWords = base.creditWords + credit,
                ),
            )
        }

    fun parse(sms: Sms, ownAccounts: Set<String> = emptySet()): SmsResult {
        val original = builtin.parse(sms, ownAccounts)
        if (extra.isEmpty() || original !is SmsResult.Skipped ||
            (original.reason != SkipReason.NotATransaction && original.reason != SkipReason.UnknownSender)
        ) return original
        val sender = sms.sender.trim().lowercase().removeSuffix("-s").removeSuffix("-t").substringAfter('-')
        val formats = triggers[sender] ?: return original
        val text = sms.body.lowercase().replace(SPACES, " ")
        if (protectedWords.any { it.containsMatchIn(text) }) return original
        val direction = formats.filter { it.first.containsMatchIn(text) }.map { it.second }.distinct()
            .singleOrNull() ?: return original
        if (direction == Direction.Debit && creditWords.any { it.containsMatchIn(text) }) return original
        if (direction == Direction.Credit && debitWords.any { it.containsMatchIn(text) }) return original
        val candidate = extra[sender]?.parse(sms, ownAccounts) as? SmsResult.Transaction ?: return original
        // Extensions cannot create reversals, failed payments or automatic ATM movements.
        return if (candidate.kind == TxnKind.Normal && candidate.instrument == SmsInstrument.Bank &&
            candidate.accountLast4 != null && candidate.direction == direction
        ) candidate else original
    }

    private companion object {
        fun phrase(word: String) = Regex("(?<![a-z])" + Regex.escape(word.trim()) + "(?![a-z])")
        val SPACES = Regex("\\s+")
        val protectedWords = (SmsRules.DEFAULT.promoWords + SmsRules.DEFAULT.atmWords).map(::phrase)
        val creditWords = SmsRules.DEFAULT.creditWords.map(::phrase)
        val debitWords = SmsRules.DEFAULT.debitWords.map(::phrase)
        val HEADER = Regex("[a-z]{6}")
        val PHRASE = Regex("[a-z]{3,24}( [a-z]{2,24}){0,3}")
    }
}
