package app.payplan.app.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import app.payplan.app.R
import app.payplan.app.ui.language.LanguagePicker
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

/** Settings; today only the language (FR-4: changeable later). */
@Composable
fun SettingsScreen(
    language: AppLanguage,
    onChooseLanguage: (AppLanguage) -> Unit,
    onSignOut: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        TextButton(onClick = onBack) { Text(stringResource(R.string.navigate_back)) }
        Text(text = stringResource(R.string.settings_title), style = MaterialTheme.typography.headlineMedium)
        Text(text = stringResource(R.string.settings_language), style = MaterialTheme.typography.titleMedium)
        LanguagePicker(selected = language, onChoose = onChooseLanguage)
        OutlinedButton(onClick = onSignOut) { Text(stringResource(R.string.settings_log_out)) }
    }
}

@Preview(showBackground = true)
@Composable
private fun SettingsScreenPreview() {
    PayPlanTheme { SettingsScreen(language = AppLanguage.English, onChooseLanguage = {}, onSignOut = {}, onBack = {}) }
}
