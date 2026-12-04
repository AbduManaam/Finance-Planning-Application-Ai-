package app.payplan.app.ui.home

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.payplan.app.R
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

@Composable
fun HomeRoute(
    onOpenSettings: () -> Unit,
    onOpenRules: () -> Unit,
    viewModel: HomeViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    HomeScreen(
        state = state,
        onOpenSettings = onOpenSettings,
        onOpenRules = onOpenRules,
        onOpenSetupItem = viewModel::open,
    )
}

/** Home placeholder until the plan screens arrive (M4–M5), with the "Finish setup" list (FR-79). */
@Composable
fun HomeScreen(
    state: HomeUiState,
    onOpenSettings: () -> Unit,
    onOpenRules: () -> Unit,
    onOpenSetupItem: (SetupItem) -> Unit,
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
        if (state.finishSetup.isNotEmpty()) FinishSetup(state.finishSetup, onOpenSetupItem)
        Button(onClick = onOpenRules) { Text(stringResource(R.string.rules_open)) }
        Text(text = stringResource(R.string.home_placeholder), style = MaterialTheme.typography.bodyMedium)
        OutlinedButton(onClick = onOpenSettings) { Text(stringResource(R.string.settings_title)) }
    }
}

@Composable
private fun FinishSetup(
    items: List<SetupItem>,
    onOpen: (SetupItem) -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
            Text(text = stringResource(R.string.finish_setup_title), style = MaterialTheme.typography.titleMedium)
            items.forEach { item ->
                TextButton(onClick = { onOpen(item) }) { Text(stringResource(item.labelRes())) }
            }
        }
    }
}

@StringRes
private fun SetupItem.labelRes(): Int =
    when (this) {
        SetupItem.AboutYou -> R.string.finish_setup_about_you
        SetupItem.FixedCosts -> R.string.finish_setup_fixed_costs
        SetupItem.Goals -> R.string.finish_setup_goals
    }

@Preview(showBackground = true)
@Composable
private fun HomeScreenPreview() {
    PayPlanTheme {
        HomeScreen(
            state = HomeUiState(listOf(SetupItem.Goals)),
            onOpenSettings = {},
            onOpenRules = {},
            onOpenSetupItem = {},
        )
    }
}
