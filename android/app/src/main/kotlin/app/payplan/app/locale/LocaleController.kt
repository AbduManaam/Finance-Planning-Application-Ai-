package app.payplan.app.locale

import androidx.appcompat.app.AppCompatDelegate
import androidx.core.os.LocaleListCompat
import app.payplan.core.data.profile.AppLanguage
import javax.inject.Inject

/** The language the app's screens are shown in (FR-4). Call on the main thread. */
interface LocaleController {
    /** The app's own language, or null if it follows the phone or uses one the app does not ship. */
    fun current(): AppLanguage?

    /** Shows every screen in [language]; Android recreates visible screens. */
    fun apply(language: AppLanguage)
}

/**
 * Per-app language through AppCompat: stored by Android 13+ (and listed in the
 * phone's settings there), and by AppCompat's `autoStoreLocales` on 8–12.
 */
class AppCompatLocaleController
    @Inject
    constructor() : LocaleController {
        override fun current(): AppLanguage? {
            val first = AppCompatDelegate.getApplicationLocales()[0] ?: return null
            return AppLanguage.fromTag(first.language)
        }

        override fun apply(language: AppLanguage) {
            AppCompatDelegate.setApplicationLocales(LocaleListCompat.forLanguageTags(language.tag))
        }
    }
