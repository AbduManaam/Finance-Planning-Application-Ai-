package app.payplan.app.ui.onboarding

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.payplan.app.R
import app.payplan.app.ui.common.FormFrame
import app.payplan.app.ui.common.MonthPicker
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.GoalPreset
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing
import java.time.format.DateTimeFormatter

@Composable
fun GoalsRoute(viewModel: GoalsViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    GoalsScreen(
        state = state.copy(form = viewModel.form),
        earliestTargetMonth = viewModel.earliestTargetMonth,
        actions =
            GoalsActions(
                onPreset = { viewModel.openForm(preset = it) },
                onCustom = { viewModel.openForm() },
                onEdit = { viewModel.openForm(goal = it) },
                onDelete = viewModel::delete,
                onMove = viewModel::move,
                onFormChange = viewModel::updateForm,
                onFormSave = viewModel::saveForm,
                onFormCancel = viewModel::cancelForm,
                onAddEmergencyFund = viewModel::addEmergencyFund,
                onDismissSuggestion = viewModel::dismissSuggestion,
                onFinish = viewModel::finish,
                onBack = viewModel::back,
            ),
    )
}

data class GoalsActions(
    val onPreset: (GoalPreset) -> Unit = {},
    val onCustom: () -> Unit = {},
    val onEdit: (Goal) -> Unit = {},
    val onDelete: (Long) -> Unit = {},
    val onMove: (id: Long, up: Boolean) -> Unit = { _, _ -> },
    val onFormChange: ((GoalForm) -> GoalForm) -> Unit = {},
    val onFormSave: (defaultName: String) -> Unit = {},
    val onFormCancel: () -> Unit = {},
    val onAddEmergencyFund: (name: String) -> Unit = {},
    val onDismissSuggestion: () -> Unit = {},
    val onFinish: () -> Unit = {},
    val onBack: () -> Unit = {},
)

/** Onboarding step 4 (FR-14, FR-15): goals in priority order. Optional (FR-79). */
@Composable
fun GoalsScreen(
    state: GoalsUiState,
    earliestTargetMonth: Int,
    actions: GoalsActions,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(text = stringResource(R.string.goals_title), style = MaterialTheme.typography.headlineMedium)
        Text(text = stringResource(R.string.goals_body), style = MaterialTheme.typography.bodyLarge)

        state.emergencyFundSuggestion?.let { EmergencyFundSuggestion(it, actions) }
        GoalList(state, earliestTargetMonth, actions)

        val form = state.form
        AnimatedContent(
            targetState = form?.takeIf { it.id == 0L },
            // Animate only when the form opens or closes; typing must not restart it.
            contentKey = { it != null },
            label = "new goal",
        ) { adding ->
            if (adding != null) {
                GoalFormCard(adding, stringResource(R.string.goal_new_title), earliestTargetMonth, actions)
            } else if (form == null) {
                PresetChooser(actions)
            }
        }

        AnimatedVisibility(visible = state.saveFailed) {
            Text(text = stringResource(R.string.save_failed), color = MaterialTheme.colorScheme.error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            TextButton(
                onClick = actions.onBack,
                enabled = form == null,
            ) { Text(stringResource(R.string.navigate_back)) }
            // FR-79: with no goals, the same button is the Skip.
            Button(onClick = actions.onFinish, enabled = form == null) {
                Text(stringResource(if (state.goals.isEmpty()) R.string.goals_skip else R.string.goals_finish))
            }
        }
    }
}

@Composable
private fun EmergencyFundSuggestion(
    amountPaise: Long,
    actions: GoalsActions,
) {
    val name = stringResource(R.string.goal_preset_emergency_fund)
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Text(text = stringResource(R.string.goals_fund_title), style = MaterialTheme.typography.titleMedium)
            Text(
                text = stringResource(R.string.goals_fund_body, Rupees.format(amountPaise)),
                style = MaterialTheme.typography.bodyMedium,
            )
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                Button(onClick = { actions.onAddEmergencyFund(name) }) { Text(stringResource(R.string.goals_fund_add)) }
                TextButton(onClick = actions.onDismissSuggestion) { Text(stringResource(R.string.not_now)) }
            }
        }
    }
}

@Composable
private fun GoalList(
    state: GoalsUiState,
    earliestTargetMonth: Int,
    actions: GoalsActions,
) {
    val form = state.form
    state.goals.forEachIndexed { index, goal ->
        key(goal.id) {
            AnimatedContent(
                targetState = form?.takeIf { it.id == goal.id },
                contentKey = { it != null },
                label = "goal ${goal.id}",
            ) { editing ->
                if (editing != null) {
                    GoalFormCard(
                        editing,
                        stringResource(R.string.editing_title, goal.name),
                        earliestTargetMonth,
                        actions,
                    )
                } else {
                    GoalCard(goal, index, isLast = index == state.goals.lastIndex, actions)
                }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PresetChooser(actions: GoalsActions) {
    Text(text = stringResource(R.string.goals_add), style = MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        GoalPreset.entries.forEach { preset ->
            AssistChip(onClick = { actions.onPreset(preset) }, label = { Text(stringResource(preset.labelRes())) })
        }
        AssistChip(onClick = actions.onCustom, label = { Text(stringResource(R.string.goal_custom)) })
    }
}

@Composable
private fun GoalCard(
    goal: Goal,
    index: Int,
    isLast: Boolean,
    actions: GoalsActions,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
            Text(
                text = stringResource(R.string.goal_card_title, index + 1, goal.name),
                style = MaterialTheme.typography.titleMedium,
            )
            Text(text = goalSummary(goal), style = MaterialTheme.typography.bodyMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.xs)) {
                TextButton(onClick = { actions.onMove(goal.id, true) }, enabled = index > 0) {
                    Text(stringResource(R.string.goal_move_up))
                }
                TextButton(onClick = { actions.onMove(goal.id, false) }, enabled = !isLast) {
                    Text(stringResource(R.string.goal_move_down))
                }
                TextButton(onClick = { actions.onEdit(goal) }) { Text(stringResource(R.string.edit)) }
                TextButton(onClick = { actions.onDelete(goal.id) }) { Text(stringResource(R.string.remove)) }
            }
        }
    }
}

@Composable
private fun goalSummary(goal: Goal): String {
    val target = Rupees.format(goal.targetPaise)
    val saved = Rupees.format(goal.savedPaise)
    val month = goal.targetYearMonth
    return if (month == null) {
        stringResource(R.string.goal_summary_no_date, target, saved)
    } else {
        val locale = LocalConfiguration.current.locales[0]
        stringResource(
            R.string.goal_summary_by,
            target,
            saved,
            yearMonthOf(month).format(DateTimeFormatter.ofPattern("MMM yyyy", locale)),
        )
    }
}

@Composable
private fun GoalFormCard(
    form: GoalForm,
    title: String,
    earliestTargetMonth: Int,
    actions: GoalsActions,
) {
    val defaultName = form.preset?.let { stringResource(it.labelRes()) }.orEmpty()
    FormFrame(title = title) {
        OutlinedTextField(
            value = form.name,
            onValueChange = { text -> actions.onFormChange { it.copy(name = text) } },
            label = { Text(stringResource(R.string.goal_name)) },
            placeholder = { if (defaultName.isNotEmpty()) Text(defaultName) },
            supportingText = { ProblemOrHint(form.problems, setOf(InputProblem.NameMissing), hint = null) },
            isError = InputProblem.NameMissing in form.problems,
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        RupeeField(
            value = form.target,
            label = stringResource(R.string.goal_target),
            problems =
                form.problems.filter {
                    it == InputProblem.AmountNotPositive || it == InputProblem.AmountTooLarge
                },
            onChange = { text -> actions.onFormChange { it.copy(target = text) } },
        )
        RupeeField(
            value = form.saved,
            label = stringResource(R.string.goal_saved),
            problems = form.problems.filter { it == InputProblem.SavedNegative || it == InputProblem.SavedAboveTarget },
            hint = R.string.goal_saved_hint,
            onChange = { text -> actions.onFormChange { it.copy(saved = text) } },
        )
        Text(text = stringResource(R.string.goal_when), style = MaterialTheme.typography.titleMedium)
        MonthPicker(
            month = form.targetMonth,
            // An edit may keep a month that has since passed.
            earliest = form.savedMonth?.let { minOf(it, earliestTargetMonth) } ?: earliestTargetMonth,
            onChange = { month -> actions.onFormChange { it.copy(targetMonth = month) } },
        )
        if (InputProblem.TargetMonthInvalid in form.problems) {
            Text(stringResource(R.string.problem_target_month), color = MaterialTheme.colorScheme.error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Button(onClick = { actions.onFormSave(defaultName) }) { Text(stringResource(R.string.save)) }
            TextButton(onClick = actions.onFormCancel) { Text(stringResource(R.string.cancel)) }
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun GoalsPreview() {
    PayPlanTheme {
        GoalsScreen(
            GoalsUiState(
                goals = listOf(Goal(1, GoalPreset.Trip, "Manali", 4_000_000, targetYearMonth = 202706, priority = 1)),
                emergencyFundSuggestion = 5_400_000,
            ),
            earliestTargetMonth = 202701,
            actions = GoalsActions(),
        )
    }
}
