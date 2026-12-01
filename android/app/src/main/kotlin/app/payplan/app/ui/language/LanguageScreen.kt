package app.payplan.app.ui.language

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.tooling.preview.Preview
import app.payplan.app.R
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Sizes
import app.payplan.core.ui.theme.Spacing

/** First open (FR-4): pick the app's language. */
@Composable
fun LanguageScreen(
    selected: AppLanguage?,
    onChoose: (AppLanguage) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(
            text = stringResource(R.string.app_name),
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.primary,
        )
        Text(text = stringResource(R.string.choose_language_title), style = MaterialTheme.typography.titleLarge)
        Text(text = stringResource(R.string.choose_language_body), style = MaterialTheme.typography.bodyLarge)
        LanguagePicker(selected = selected, onChoose = onChoose)
    }
}

/** One radio row per shipped language, each named in its own script. */
@Composable
fun LanguagePicker(
    selected: AppLanguage?,
    onChoose: (AppLanguage) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.selectableGroup()) {
        AppLanguage.entries.forEach { language ->
            Row(
                modifier =
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = Sizes.minTouchTarget)
                        .selectable(
                            selected = language == selected,
                            onClick = { onChoose(language) },
                            role = Role.RadioButton,
                        ),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // The row handles the click; a second target would be read twice by TalkBack.
                RadioButton(selected = language == selected, onClick = null)
                Text(
                    text = stringResource(language.labelRes()),
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(start = Spacing.md),
                )
            }
        }
    }
}

private fun AppLanguage.labelRes(): Int =
    when (this) {
        AppLanguage.English -> R.string.language_english
        AppLanguage.Malayalam -> R.string.language_malayalam
    }

@Preview(showBackground = true)
@Composable
private fun LanguageScreenPreview() {
    PayPlanTheme { LanguageScreen(selected = AppLanguage.Malayalam, onChoose = {}) }
}
