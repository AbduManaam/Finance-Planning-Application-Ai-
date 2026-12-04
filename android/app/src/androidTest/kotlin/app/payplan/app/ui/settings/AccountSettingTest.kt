package app.payplan.app.ui.settings

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** FR-1 on a device: the account is offered in Settings, and only there. */
@RunWith(AndroidJUnit4::class)
class AccountSettingTest {
    @get:Rule val compose = createComposeRule()

    private fun text(id: Int) = InstrumentationRegistry.getInstrumentation().targetContext.getString(id)

    private fun settings(
        signedIn: Boolean,
        onSignIn: () -> Unit = {},
        onSignOut: () -> Unit = {},
    ) {
        compose.setContent {
            PayPlanTheme {
                SettingsScreen(
                    state =
                        SettingsState(
                            language = AppLanguage.English,
                            appLock = AppLockSetting(enabled = false, available = true),
                            signedIn = signedIn,
                        ),
                    actions = SettingsActions(onSignOut = onSignOut, onSignIn = onSignIn),
                )
            }
        }
    }

    @Test
    fun withNoAccountSettingsOffersSignIn() {
        var signIn = 0
        settings(signedIn = false, onSignIn = { signIn++ })

        compose.onNodeWithText(text(R.string.settings_account_signed_out)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.settings_sign_in)).performClick()
        assertEquals(1, signIn)
    }

    @Test
    fun whenSignedInSettingsOffersLogOut() {
        var signOut = 0
        settings(signedIn = true, onSignOut = { signOut++ })

        compose.onNodeWithText(text(R.string.settings_account_signed_in)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.settings_log_out)).performClick()
        assertEquals(1, signOut)
    }
}
