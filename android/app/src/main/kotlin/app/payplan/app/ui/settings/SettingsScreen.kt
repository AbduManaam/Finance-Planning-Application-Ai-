package app.payplan.app.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import app.payplan.app.R
import app.payplan.app.ui.language.LanguagePicker
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Sizes
import app.payplan.core.ui.theme.Spacing

/** The app lock row: [available] is false when the phone has no screen lock. */
data class AppLockSetting(
    val enabled: Boolean,
    val available: Boolean,
)

data class SettingsState(
    val language: AppLanguage,
    val appLock: AppLockSetting,
)

/** Everything the Settings screen can ask for. */
data class SettingsActions(
    val onChooseLanguage: (AppLanguage) -> Unit = {},
    val onAppLockChange: (Boolean) -> Unit = {},
    val onSignOut: () -> Unit = {},
    val onBack: () -> Unit = {},
)

/** Settings: language (FR-4), app lock (FR-3), log out. */
@Composable
fun SettingsScreen(
    state: SettingsState,
    actions: SettingsActions,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        TextButton(onClick = actions.onBack) { Text(stringResource(R.string.navigate_back)) }
        Text(text = stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineMedium)
        Text(text = stringResource(R.string.settings_language), style = MaterialTheme.typography.titleMedium)
        LanguagePicker(selected = state.language, onChoose = actions.onChooseLanguage)
        AppLockRow(state.appLock, actions.onAppLockChange)
        OutlinedButton(onClick = actions.onSignOut) { Text(stringResource(R.string.settings_log_out)) }
    }
}

@Composable
private fun AppLockRow(
    setting: AppLockSetting,
    onChange: (Boolean) -> Unit,
) {
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = Sizes.minTouchTarget)
                .toggleable(
                    value = setting.enabled,
                    // Turning it off is always allowed, even if the screen lock was removed since.
                    enabled = setting.available || setting.enabled,
                    role = Role.Switch,
                    onValueChange = onChange,
                ),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = stringResource(R.string.settings_app_lock), style = MaterialTheme.typography.titleMedium)
            Text(
                text =
                    stringResource(
                        if (setting.available) {
                            R.string.settings_app_lock_body
                        } else {
                            R.string.settings_app_lock_no_screen_lock
                        },
                    ),
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        // The row handles the toggle; a second target would be read twice by TalkBack.
        Switch(checked = setting.enabled, onCheckedChange = null, enabled = setting.available || setting.enabled)
    }
}

@Preview(showBackground = true)
@Composable
private fun SettingsScreenPreview() {
    PayPlanTheme {
        SettingsScreen(
            state = SettingsState(AppLanguage.English, AppLockSetting(enabled = true, available = true)),
            actions = SettingsActions(),
        )
    }
}
