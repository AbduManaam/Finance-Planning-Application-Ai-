package app.payplan.core.data.profile

/** Languages the app ships (FR-4). [tag] is the BCP 47 tag stored in the profile. */
enum class AppLanguage(
    val tag: String,
) {
    English("en"),
    Malayalam("ml"),
    ;

    companion object {
        /** The language for [tag], or null if the app does not ship it. */
        fun fromTag(tag: String?): AppLanguage? = entries.firstOrNull { it.tag == tag }
    }
}

/** The user's settings. Exists once the language has been chosen at first open. */
data class Profile(
    val language: AppLanguage,
    val persona: String,
    val dailyFloorPaise: Long,
    val appLockEnabled: Boolean,
) {
    companion object {
        /** Assistant style (FR-56: pro or buddy) until the user picks one. */
        const val DEFAULT_PERSONA = "pro"

        /** ₹200 a day, the spend floor (D-5). */
        const val DEFAULT_DAILY_FLOOR_PAISE = 20_000L
    }
}
