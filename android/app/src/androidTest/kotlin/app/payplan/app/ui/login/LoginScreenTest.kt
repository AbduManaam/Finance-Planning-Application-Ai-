package app.payplan.app.ui.login

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** FR-1 on a device: the two login steps render and report what the user does. */
@RunWith(AndroidJUnit4::class)
class LoginScreenTest {
    @get:Rule val compose = createComposeRule()

    private val resources = InstrumentationRegistry.getInstrumentation().targetContext.resources

    private fun text(id: Int) = resources.getString(id)

    @Test
    fun googleAndGuestActionsDoNotRequireAPhoneNumber() {
        var google = 0
        var guest = 0
        compose.setContent {
            PayPlanTheme {
                LoginScreen(LoginUiState(), LoginActions(onGoogle = { google++ }, onBack = { guest++ }))
            }
        }
        compose.onNodeWithText(text(R.string.login_google)).performClick()
        compose.onNodeWithText(text(R.string.login_continue_without_account)).performClick()
        assertEquals(1, google)
        assertEquals(1, guest)
    }

    @Test
    fun phoneStepReportsTheNumberAndSend() {
        val typed = mutableListOf<String>()
        var sent = 0
        compose.setContent {
            PayPlanTheme {
                LoginScreen(
                    state = LoginUiState(),
                    actions = LoginActions(onPhoneChange = { typed += it }, onSendCode = { sent++ }),
                )
            }
        }

        compose.onNodeWithText(text(R.string.login_phone_label)).performTextInput("9876543210")
        compose.onNodeWithText(text(R.string.login_send_code)).performClick()

        assertEquals("9876543210", typed.last())
        assertEquals(1, sent)
    }

    @Test
    fun codeStepShowsTheMaskedNumberAndTheLock() {
        val phone = PhoneNumber.parseIndian("9876543210")!!
        compose.setContent {
            PayPlanTheme {
                LoginScreen(
                    state = LoginUiState(phone = phone, error = LoginError.Locked(minutesLeft = 15)),
                    actions = LoginActions(),
                )
            }
        }

        compose.onNodeWithText(resources.getString(R.string.login_code_title, phone.masked())).assertIsDisplayed()
        compose.onNodeWithText(resources.getQuantityString(R.plurals.login_locked, 15, 15)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.login_verify)).assertIsNotEnabled()
    }
}
