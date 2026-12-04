package app.payplan.app.ui.home

import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** FR-79 on a device: the "Finish setup" list. */
@RunWith(AndroidJUnit4::class)
class HomeScreenTest {
    @get:Rule val compose = createComposeRule()

    private val res = InstrumentationRegistry.getInstrumentation().targetContext.resources

    @Test
    fun aSkippedStepIsListedAndOpens() {
        val opened = mutableListOf<SetupItem>()
        compose.setContent {
            PayPlanTheme {
                HomeScreen(
                    HomeUiState(listOf(SetupItem.Goals)),
                    onOpenSettings = {},
                    onOpenRules = {},
                    onOpenSetupItem = { opened += it },
                )
            }
        }
        compose.onNodeWithText(res.getString(R.string.finish_setup_about_you)).assertDoesNotExist()
        compose.onNodeWithText(res.getString(R.string.finish_setup_goals)).performScrollTo().performClick()
        assertEquals(listOf(SetupItem.Goals), opened)
    }

    @Test
    fun aCompleteSetupHidesTheList() {
        compose.setContent {
            PayPlanTheme {
                HomeScreen(HomeUiState(), onOpenSettings = {}, onOpenRules = {}, onOpenSetupItem = {})
            }
        }
        compose.onNodeWithText(res.getString(R.string.finish_setup_title)).assertDoesNotExist()
    }
}
