package app.payplan.sms

/**
 * What the parser knows about Indian bank SMS. Kept as data so the server can
 * send updated rules without an app release (FR-74); [DEFAULT] ships in the
 * app. Every list is lower case.
 */
data class SmsRules(
    /** DLT header cores (the part after "XX-") of banks and UPI apps (FR-28). */
    val senders: Set<String>,
    /** Any of these means a one-time password: never parsed or stored (FR-28). */
    val otpWords: List<String>,
    /** Any of these, with no transaction verb, means an advert (FR-28). */
    val promoWords: List<String>,
    val debitWords: List<String>,
    val creditWords: List<String>,
    val refundWords: List<String>,
    val reversalWords: List<String>,
    val failedWords: List<String>,
    /** Moves between the user's own accounts are ignored (FR-31). */
    val ownTransferWords: List<String>,
    /** An amount right after one of these is a balance or limit, not the spend. */
    val balanceWords: List<String>,
    /** Clues that a debit is an ATM cash withdrawal moving money to Cash Wallet (FR-35). */
    val atmWords: List<String> = DEFAULT_ATM_WORDS,
    /** Clues that a spend happened on a credit card (FR-35). */
    val creditCardWords: List<String> = DEFAULT_CREDIT_CARD_WORDS,
    /** Clues that a debit or payment settles a credit card bill (already counted on swipe, FR-35). */
    val cardBillWords: List<String> = DEFAULT_CARD_BILL_WORDS,
) {
    companion object {
        val DEFAULT_ATM_WORDS = listOf("atm", "cash withdrawal", "cash withdrawn", "cash wdl", "atm wdl")
        val DEFAULT_CREDIT_CARD_WORDS = listOf("credit card", "avl limit", "avl lmt", "credit limit", "cc ending")
        val DEFAULT_CARD_BILL_WORDS =
            listOf(
                "credit card bill",
                "towards credit card",
                "toward credit card",
                "towards your credit card",
                "toward your credit card",
                "cc bill",
                "card bill payment",
                "credit card payment",
            )

        val DEFAULT =
            SmsRules(
                senders =
                    setOf(
                        // Public and private banks
                        "sbiinb", "sbiupi", "sbipsg", "cbssbi", "atmsbi", "sbmsms",
                        "hdfcbk", "hdfcbn", "icicib", "icicit", "axisbk", "axisin",
                        "kotakb", "kotakm", "pnbsms", "punbnk", "bobtxn", "bobsms",
                        "canbnk", "unionb", "ubiinb", "idfcfb", "indusb", "yesbnk",
                        "boiind", "centbk", "iobchn", "iobbnk", "indbnk", "ucobnk",
                        "auspfb", "rblbnk", "bandhn", "idbibk",
                        // Kerala banks
                        "fedbnk", "fedfib", "sibsms", "sibank", "csbbnk", "dhanbk",
                        "esafbk", "kgbank", "keralb",
                        // Payments banks and UPI apps
                        "paytmb", "airbnk", "ippbnk", "finobk", "jiopbk", "phonpe",
                    ),
                otpWords = listOf("otp", "one time password", "one-time password", "verification code", "passcode"),
                promoWords =
                    listOf(
                        "pre-approved", "preapproved", "pre approved", "offer", "apply now", "click here",
                        "eligible for", "congratulations", "win ", "lucky", "limited period", "upgrade your",
                    ),
                debitWords =
                    listOf(
                        "debited", "debit", "spent", "sent", "paid", "withdrawn", "withdrawal",
                        "purchase", "deducted", "transferred to", "trf to", "used for", "used at",
                    ),
                // Not bare "credit": "Credit Card" appears in card spends.
                creditWords = listOf("credited", "received", "deposited"),
                refundWords = listOf("refund", "refunded"),
                reversalWords = listOf("reversed", "reversal"),
                failedWords = listOf("failed", "declined", "unsuccessful", "not processed"),
                ownTransferWords = listOf("self transfer", "to self", "own account", "between your accounts"),
                balanceWords = listOf("bal", "balance", "limit", "avl", "available"),
            )
    }
}
