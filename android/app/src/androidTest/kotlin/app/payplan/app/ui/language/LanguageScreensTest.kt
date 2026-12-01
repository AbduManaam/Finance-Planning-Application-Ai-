package app.payplan.app.ui.language

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.app.ui.settings.AppLockSetting
import app.payplan.app.ui.settings.SettingsActions
import app.payplan.app.ui.settings.SettingsScreen
import app.payplan.app.ui.settings.SettingsState
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** FR-4 on a device: the shared [LanguagePicker] and both screens that use it. */
@RunWith(AndroidJUnit4::class)
class LanguageScreensTest {
    @get:Rule val compose = createComposeRule()

    private fun text(id: Int) = InstrumentationRegistry.getInstrumentation().targetContext.getString(id)

    @Test
    fun pickerShowsBothLanguagesInTheirOwnScriptAndReportsTheTappedOne() {
        val chosen = mutableListOf<AppLanguage>()
        compose.setContent {
            PayPlanTheme { LanguagePicker(selected = AppLanguage.English, onChoose = { chosen += it }) }
        }

        compose.onNodeWithText("English").assertIsSelected()
        compose.onNodeWithText("മലയാളം").assertIsNotSelected().performClick()

        assertEquals(listOf(AppLanguage.Malayalam), chosen)
    }

    @Test
    fun firstOpenScreenAsksForTheLanguage() {
        val chosen = mutableListOf<AppLanguage>()
        compose.setContent { PayPlanTheme { LanguageScreen(selected = null, onChoose = { chosen += it }) } }

        compose.onNodeWithText(text(R.string.choose_language_title)).assertIsDisplayed()
        compose.onNodeWithText("English").assertIsNotSelected()
        compose.onNodeWithText("മലയാളം").assertIsNotSelected().performClick()

        assertEquals(listOf(AppLanguage.Malayalam), chosen)
    }

    @Test
    fun settingsMarksTheCurrentLanguageAndGoesBack() {
        val chosen = mutableListOf<AppLanguage>()
        var back = 0
        compose.setContent {
            PayPlanTheme {
                SettingsScreen(
                    state = SettingsState(AppLanguage.Malayalam, AppLockSetting(enabled = false, available = true)),
                    actions = SettingsActions(onChooseLanguage = { chosen += it }, onBack = { back++ }),
                )
            }
        }

        compose.onNodeWithText("മലയാളം").assertIsSelected()
        compose.onNodeWithText("English").performClick()
        compose.onNodeWithText(text(R.string.navigate_back)).performClick()

        assertEquals(listOf(AppLanguage.English), chosen)
        assertEquals(1, back)
    }
}
