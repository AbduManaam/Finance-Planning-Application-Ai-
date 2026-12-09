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
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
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
    /** FR-1: an account is optional; it is what backup, restore and paid features need. */
    val signedIn: Boolean = false,
    val accountProvider: String? = null,
    val maskedPhone: String? = null,
    val logoutFailed: Boolean = false,
)

/** Everything the Settings screen can ask for. */
data class SettingsActions(
    val onChooseLanguage: (AppLanguage) -> Unit = {},
    val onAppLockChange: (Boolean) -> Unit = {},
    val onSignOut: () -> Unit = {},
    val onSignIn: () -> Unit = {},
    val onBack: () -> Unit = {},
    /** Opens the phone's security settings, where the user sets a screen lock. */
    val onOpenSecuritySettings: () -> Unit = {},
)

/** Settings: language (FR-4), app lock (FR-3), and the optional account (FR-1). */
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
        AppLockRow(state.appLock, actions.onAppLockChange, actions.onOpenSecuritySettings)
        AccountRow(state.signedIn, actions)
        if (state.signedIn && state.accountProvider == "google") {
            Text(stringResource(R.string.settings_account_google))
        }
        if (state.signedIn && state.maskedPhone != null) {
            Text(stringResource(R.string.settings_account_phone, state.maskedPhone))
        }
        if (state.logoutFailed) {
            Text(stringResource(R.string.settings_logout_failed), color = MaterialTheme.colorScheme.error)
        }
    }
}

/**
 * FR-1: PayPlan is used without an account. Signing in is offered here, and
 * only here, because it buys backup, restore and the paid features — nothing
 * on any other screen waits for it.
 */
@Composable
private fun AccountRow(
    signedIn: Boolean,
    actions: SettingsActions,
) {
    Text(text = stringResource(R.string.settings_account), style = MaterialTheme.typography.titleMedium)
    Text(
        text =
            stringResource(
                if (signedIn) R.string.settings_account_signed_in else R.string.settings_account_signed_out,
            ),
        style = MaterialTheme.typography.bodyMedium,
    )
    if (signedIn) {
        OutlinedButton(onClick = actions.onSignOut) { Text(stringResource(R.string.settings_log_out)) }
    } else {
        OutlinedButton(onClick = actions.onSignIn) { Text(stringResource(R.string.settings_sign_in)) }
    }
}

/**
 * The app lock switch. With no screen lock on the phone it cannot be turned on,
 * but it stays tappable: a disabled switch ignores the tap and the user cannot
 * tell why. The tap explains and offers the phone's security settings instead.
 */
@Composable
private fun AppLockRow(
    setting: AppLockSetting,
    onChange: (Boolean) -> Unit,
    onOpenSecuritySettings: () -> Unit,
) {
    var explain by rememberSaveable { mutableStateOf(false) }
    Row(
        modifier =
            Modifier
                .fillMaxWidth()
                .heightIn(min = Sizes.minTouchTarget)
                .toggleable(value = setting.enabled, role = Role.Switch) { wanted ->
                    // Turning it off is always allowed, even if the screen lock was removed since.
                    if (wanted && !setting.available) explain = true else onChange(wanted)
                },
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
        Switch(checked = setting.enabled, onCheckedChange = null)
    }
    if (explain) {
        AlertDialog(
            onDismissRequest = { explain = false },
            title = { Text(stringResource(R.string.settings_app_lock_no_screen_lock)) },
            text = { Text(stringResource(R.string.settings_app_lock_needs_screen_lock_body)) },
            confirmButton = {
                TextButton(onClick = {
                    explain = false
                    onOpenSecuritySettings()
                }) { Text(stringResource(R.string.open_security_settings)) }
            },
            dismissButton = {
                TextButton(onClick = { explain = false }) { Text(stringResource(R.string.not_now)) }
            },
        )
    }
}

@Preview(showBackground = true)
@Composable
private fun SettingsScreenPreview() {
    PayPlanTheme {
        SettingsScreen(
            state =
                SettingsState(
                    language = AppLanguage.English,
                    appLock = AppLockSetting(enabled = true, available = true),
                ),
            actions = SettingsActions(),
        )
    }
}
