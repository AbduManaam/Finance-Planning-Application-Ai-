package app.payplan.app.ui.home

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import app.payplan.app.R
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

/** Home placeholder until the plan screens arrive (M3–M4). */
@Composable
fun HomeScreen(
    onOpenSettings: () -> Unit,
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
        Text(text = stringResource(R.string.tagline), style = MaterialTheme.typography.bodyLarge)
        Text(text = stringResource(R.string.home_placeholder), style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(onClick = onOpenSettings) { Text(stringResource(R.string.settings_title)) }
    }
}

@Preview(showBackground = true)
@Composable
private fun HomeScreenPreview() {
    PayPlanTheme { HomeScreen(onOpenSettings = {}) }
}
