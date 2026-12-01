package app.payplan.app.ui.language

import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** FR-4 on a device: both languages are offered in their own script and a tap chooses one. */
@RunWith(AndroidJUnit4::class)
class LanguagePickerTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun showsBothLanguagesAndReportsTheTappedOne() {
        val chosen = mutableListOf<AppLanguage>()
        compose.setContent {
            PayPlanTheme { LanguagePicker(selected = AppLanguage.English, onChoose = { chosen += it }) }
        }

        compose.onNodeWithText("English").assertIsSelected()
        compose.onNodeWithText("മലയാളം").assertIsNotSelected().performClick()

        assertEquals(listOf(AppLanguage.Malayalam), chosen)
    }
}
