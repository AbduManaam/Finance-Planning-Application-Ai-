package app.payplan.app.ui.plan

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.payplan.app.R
import app.payplan.app.plan.RuleChoices
import app.payplan.app.plan.RuleOption
import app.payplan.app.ui.common.Rupees
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
fun RulesRoute(
    onBack: () -> Unit,
    viewModel: RulesViewModel = hiltViewModel(),
) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    RulesScreen(
        state = state,
        editor = { amount -> CustomEditorRoute(amount) },
        actions =
            RulesActions(
                onToggle = viewModel::toggle,
                onChoose = viewModel::choose,
                onDismissBlocked = viewModel::dismissBlocked,
                onBack = onBack,
            ),
    )
}

class RulesActions(
    val onToggle: (String) -> Unit,
    val onChoose: (RuleOption) -> Unit,
    val onDismissBlocked: () -> Unit,
    val onBack: () -> Unit,
)

/**
 * The six rules with an explanation, who each suits and its trade-off
 * (FR-19), the user's own amounts per month, week and day (FR-20) and the
 * Recommended badge (FR-21). Every amount here was worked out by the engine.
 */
@Composable
fun RulesScreen(
    state: RulesUiState,
    actions: RulesActions,
    modifier: Modifier = Modifier,
    editor: @Composable (Long) -> Unit = {},
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(text = stringResource(R.string.rules_title), style = MaterialTheme.typography.headlineSmall)
        state.choices?.let { Summary(it) }
        state.problem?.let { Problem(it, state.shortfallPaise) }
        if (state.saveFailed) {
            Text(
                text = stringResource(R.string.rules_save_failed),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.error,
            )
        }
        state.choices?.options?.forEach { option ->
            RuleCard(
                option = option,
                chosen = option.id == state.chosenRule && (option.id != "custom" || option.splitJson == state.chosenSplitJson),
                open = state.openCard == option.key,
                actions = actions,
            )
        }
        state.choices?.let { editor(it.toPlanPaise) }
        if (state.choices != null) ZeroBasedCard(recommended = state.choices.zeroBasedRecommended)
        TextButton(onClick = actions.onBack) { Text(stringResource(R.string.navigate_back)) }
    }
    state.changeBlocked?.let { blocked ->
        AlertDialog(
            onDismissRequest = actions.onDismissBlocked,
            confirmButton = {
                TextButton(onClick = actions.onDismissBlocked) { Text(stringResource(R.string.rules_blocked_ok)) }
            },
            text = {
                Text(
                    stringResource(
                        R.string.rules_blocked,
                        blocked.lastChangedOn.onScreen(),
                        blocked.nextAllowedOn.onScreen(),
                    ),
                )
            },
        )
    }
}

@Composable
private fun Summary(choices: RuleChoices) {
    Text(
        text =
            stringResource(
                R.string.rules_to_plan,
                Rupees.format(choices.incomePaise),
                Rupees.format(choices.monthlyFixedPaise),
                Rupees.format(choices.toPlanPaise),
            ),
        style = MaterialTheme.typography.bodyLarge,
    )
}

@Composable
private fun Problem(
    problem: RulesProblem,
    shortfallPaise: Long,
) {
    val text =
        when (problem) {
            RulesProblem.NoIncome -> stringResource(R.string.rules_no_income)
            RulesProblem.Shortfall -> stringResource(R.string.rules_shortfall, Rupees.format(shortfallPaise))
            RulesProblem.EngineFailed -> stringResource(R.string.rules_engine_failed)
        }
    Text(text = text, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.error)
}

@Composable
private fun RuleCard(
    option: RuleOption,
    chosen: Boolean,
    open: Boolean,
    actions: RulesActions,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(Spacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = option.name(), style = MaterialTheme.typography.titleMedium)
                if (option.recommended) Badge(R.string.rules_recommended)
                if (chosen) Badge(R.string.rules_chosen)
            }
            Text(text = stringResource(option.aboutRes()), style = MaterialTheme.typography.bodyMedium)
            Labelled(R.string.rules_suits, stringResource(option.suitsRes()))
            Labelled(R.string.rules_tradeoff, stringResource(option.tradeoffRes()))
            Text(
                text =
                    stringResource(
                        R.string.rules_spend_periods,
                        Rupees.format(option.spend.monthPaise),
                        Rupees.format(option.spend.weekPaise),
                        Rupees.format(option.spend.dayPaise),
                    ),
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = FontWeight.Medium,
            )
            TextButton(onClick = { actions.onToggle(option.key) }) {
                Text(stringResource(if (open) R.string.rules_hide_amounts else R.string.rules_show_amounts))
            }
            AnimatedVisibility(visible = open) {
                Column(verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
                    option.buckets.forEach { bucket ->
                        Text(
                            text =
                                stringResource(
                                    R.string.rules_bucket_row,
                                    bucket.name,
                                    Rupees.format(bucket.amountPaise),
                                ),
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    Text(
                        text = stringResource(R.string.rules_per_day, Rupees.format(option.spend.dayPaise)),
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Text(
                        text = stringResource(R.string.rules_per_week, Rupees.format(option.spend.weekPaise)),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
            if (!chosen) {
                Button(onClick = { actions.onChoose(option) }) { Text(stringResource(R.string.rules_choose)) }
            }
        }
    }
}

/** FR-19: Zero-based is offered and explained; its jobs are set up in M4.4. */
@Composable
private fun ZeroBasedCard(recommended: Boolean) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
            Row(
                horizontalArrangement = Arrangement.spacedBy(Spacing.sm),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = stringResource(R.string.rule_zero_name), style = MaterialTheme.typography.titleMedium)
                if (recommended) Badge(R.string.rules_recommended)
            }
            Text(text = stringResource(R.string.rule_zero_about), style = MaterialTheme.typography.bodyMedium)
            Labelled(R.string.rules_suits, stringResource(R.string.rule_zero_suits))
            Labelled(R.string.rules_tradeoff, stringResource(R.string.rule_zero_tradeoff))
            Text(text = stringResource(R.string.rule_zero_next), style = MaterialTheme.typography.bodySmall)
        }
    }
}

@Composable
private fun LocalDate.onScreen(): String = format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM))

@Preview(showBackground = true)
@Composable
private fun RulesScreenPreview() {
    PayPlanTheme {
        RulesScreen(
            state = RulesUiState(loading = false, problem = RulesProblem.NoIncome),
            actions = RulesActions({}, {}, {}, {}),
        )
    }
}
