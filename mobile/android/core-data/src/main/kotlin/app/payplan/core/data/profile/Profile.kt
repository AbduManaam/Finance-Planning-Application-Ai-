package app.payplan.core.data.profile

import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation

/** Languages the app ships (FR-4). [tag] is the BCP 47 tag stored in the profile. */
enum class AppLanguage(
    val tag: String,
) {
    English("en"),
    Malayalam("ml"),
    Hindi("hi"),
    ;

    companion object {
        /** The language for [tag], or null if the app does not ship it. */
        fun fromTag(tag: String?): AppLanguage? = entries.firstOrNull { it.tag == tag }
    }
}

/** Onboarding steps in order (M3). The app resumes at the stored step after a restart. */
enum class OnboardingStep(
    val key: String,
) {
    AboutYou("about_you"),
    Income("income"),
    FixedCosts("fixed_costs"),
    Goals("goals"),
    Done("done"),
    ;

    companion object {
        fun fromKey(key: String): OnboardingStep = entries.firstOrNull { it.key == key } ?: AboutYou
    }
}

/** The user's settings. Exists once the language has been chosen at first open. */
data class Profile(
    val language: AppLanguage,
    val persona: String,
    val dailyFloorPaise: Long,
    val appLockEnabled: Boolean,
    /** Null: skipped or not answered yet (FR-79); the rule suggestion then uses "other". */
    val ageBand: AgeBand? = null,
    val occupation: Occupation? = null,
    val onboardingStep: OnboardingStep = OnboardingStep.AboutYou,
    /** "I have no fixed costs" (Q-L option B), which differs from "not answered". */
    val noFixedCosts: Boolean = false,
    /**
     * FR-9: the user's **preference** for planning each income separately,
     * recorded in onboarding. Nothing that plans money reads it: how a plan
     * was built is `plans.mode` (`PlanMode`) on the plan row. Hidden in v1
     * (Q-O) and returning at M12 with Plus; the column is kept so the
     * preference survives until then.
     */
    val planPerSource: Boolean = false,
    /** The text font, one of [FONTS]; "system" uses the phone's own font. */
    val font: String = DEFAULT_FONT,
    /** Optional user-facing name displayed on Home & Profile sheet. */
    val displayName: String? = null,
) {
    companion object {
        /** Assistant style (FR-56: pro or buddy) until the user picks one. */
        const val DEFAULT_PERSONA = "pro"

        /** The assistant styles a user can pick (FR-56). */
        val PERSONAS = setOf("pro", "buddy")

        /** The phone's own font, until the user picks another. */
        const val DEFAULT_FONT = "system"

        /** Fonts the app ships, besides the phone's own (all SIL Open Font License). */
        val FONTS = setOf("system", "inter", "jakarta", "serif")

        /** ₹200 a day, the spend floor (D-5). */
        const val DEFAULT_DAILY_FLOOR_PAISE = 20_000L

        /** Upper bound matching the engine's MaxAmount (₹10 lakh crore). */
        const val MAX_DAILY_FLOOR_PAISE = 1_000_000_000_000_000L

        /** Approved maximum length for optional local display names. */
        const val MAX_DISPLAY_NAME_LENGTH = 60

        /** Trims whitespace, treats blank input as null, and caps at [MAX_DISPLAY_NAME_LENGTH]. */
        fun normalizeDisplayName(name: String?): String? =
            name?.trim()?.takeIf { it.isNotEmpty() }?.take(MAX_DISPLAY_NAME_LENGTH)
    }
}
