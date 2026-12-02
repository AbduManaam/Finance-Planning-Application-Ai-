package app.payplan.app.ui.lock

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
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

/** FR-3 on a device: the lock screen and the Settings switch. */
@RunWith(AndroidJUnit4::class)
class AppLockScreensTest {
    @get:Rule val compose = createComposeRule()

    private fun text(id: Int) = InstrumentationRegistry.getInstrumentation().targetContext.getString(id)

    @Test
    fun lockScreenAsksAtOnceAndAgainOnTap() {
        var asked = 0
        var tapped = 0
        compose.setContent { PayPlanTheme { LockScreen(onAsk = { asked++ }, onUnlockTap = { tapped++ }) } }
        compose.waitForIdle()
        assertEquals("asks as soon as it is shown", 1, asked)

        compose.onNodeWithText(text(R.string.lock_unlock)).performClick()
        assertEquals(1, tapped)
    }

    @Test
    fun settingsSwitchReportsTheWantedState() {
        val changes = mutableListOf<Boolean>()
        settings(AppLockSetting(enabled = true, available = true), { changes += it })

        compose.onNodeWithText(text(R.string.settings_app_lock)).assertIsOn().performClick()
        assertEquals(listOf(false), changes)
    }

    @Test
    fun withoutAScreenLockATapExplainsAndOpensTheSecuritySettings() {
        // Phone check, step 8: a disabled switch ignored the tap and said nothing.
        val changes = mutableListOf<Boolean>()
        var opened = 0
        settings(AppLockSetting(enabled = false, available = false), { changes += it }) { opened++ }

        compose
            .onNodeWithText(text(R.string.settings_app_lock))
            .assertIsOff()
            .assertIsEnabled()
            .performClick()
        compose.onNodeWithText(text(R.string.settings_app_lock_needs_screen_lock_body)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.open_security_settings)).performClick()

        assertEquals("opens the phone's security settings", 1, opened)
        assertEquals("the lock is not turned on", emptyList<Boolean>(), changes)
        compose.onNodeWithText(text(R.string.settings_app_lock_needs_screen_lock_body)).assertDoesNotExist()
    }

    @Test
    fun notNowClosesTheExplanationAndChangesNothing() {
        val changes = mutableListOf<Boolean>()
        var opened = 0
        settings(AppLockSetting(enabled = false, available = false), { changes += it }) { opened++ }

        compose.onNodeWithText(text(R.string.settings_app_lock)).performClick()
        compose.onNodeWithText(text(R.string.not_now)).performClick()

        compose.onNodeWithText(text(R.string.settings_app_lock_needs_screen_lock_body)).assertDoesNotExist()
        assertEquals(0, opened)
        assertEquals(emptyList<Boolean>(), changes)
    }

    @Test
    fun aLockThatIsOnCanBeTurnedOffEvenWithoutAScreenLock() {
        val changes = mutableListOf<Boolean>()
        settings(AppLockSetting(enabled = true, available = false), { changes += it })

        compose.onNodeWithText(text(R.string.settings_app_lock)).assertIsOn().performClick()
        assertEquals(listOf(false), changes)
    }

    private fun settings(
        appLock: AppLockSetting,
        onChange: (Boolean) -> Unit,
        onOpenSecuritySettings: () -> Unit = {},
    ) {
        compose.setContent {
            PayPlanTheme {
                SettingsScreen(
                    state = SettingsState(AppLanguage.English, appLock),
                    actions =
                        SettingsActions(
                            onAppLockChange = onChange,
                            onOpenSecuritySettings = onOpenSecuritySettings,
                        ),
                )
            }
        }
    }
}
