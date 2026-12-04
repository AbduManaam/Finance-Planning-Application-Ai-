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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.payplan.app.R
import app.payplan.app.plan.SetAside
import app.payplan.app.ui.common.ChoiceChip
import app.payplan.app.ui.common.FormFrame
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

@Composable
fun FixedCostsRoute(viewModel: FixedCostsViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    FixedCostsScreen(
        state = state.copy(form = viewModel.form, formMonthly = viewModel.formMonthly),
        actions =
            FixedCostsActions(
                onPreset = { viewModel.openForm(preset = it) },
                onCustom = { viewModel.openForm() },
                onEdit = { viewModel.openForm(cost = it) },
                onDelete = viewModel::delete,
                onFormChange = viewModel::updateForm,
                onFormSave = viewModel::saveForm,
                onFormCancel = viewModel::cancelForm,
                onNone = viewModel::noFixedCosts,
                onNext = viewModel::next,
                onBack = viewModel::back,
            ),
    )
}

data class FixedCostsActions(
    val onPreset: (FixedCostPreset) -> Unit = {},
    val onCustom: () -> Unit = {},
    val onEdit: (FixedCost) -> Unit = {},
    val onDelete: (Long) -> Unit = {},
    val onFormChange: ((FixedCostForm) -> FixedCostForm) -> Unit = {},
    val onFormSave: (defaultName: String) -> Unit = {},
    val onFormCancel: () -> Unit = {},
    val onNone: () -> Unit = {},
    val onNext: () -> Unit = {},
    val onBack: () -> Unit = {},
)

/** Onboarding step 3 (FR-10–12). Fixed costs are set aside before any plan (Q-L: no skip). */
@Composable
fun FixedCostsScreen(
    state: FixedCostsUiState,
    actions: FixedCostsActions,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(text = stringResource(R.string.fixed_title), style = MaterialTheme.typography.headlineMedium)
        Text(text = stringResource(R.string.fixed_body), style = MaterialTheme.typography.bodyLarge)

        val form = state.form
        CostsWithTotal(state, actions)

        // A new cost's form opens where the presets were.
        AnimatedContent(
            targetState = form?.takeIf { it.id == 0L },
            // Animate only when the form opens or closes; typing must not restart it.
            contentKey = { it != null },
            label = "new cost",
        ) { adding ->
            if (adding != null) {
                FixedCostFormCard(
                    form = adding,
                    title = stringResource(R.string.fixed_new_title),
                    monthly = state.formMonthly,
                    incomes = state.incomes,
                    actions = actions,
                )
            } else if (form == null) {
                PresetChooser(actions)
            }
        }

        AnimatedVisibility(visible = state.saveFailed) {
            Text(text = stringResource(R.string.save_failed), color = MaterialTheme.colorScheme.error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            TextButton(onClick = actions.onBack) { Text(stringResource(R.string.navigate_back)) }
            Button(onClick = actions.onNext, enabled = state.canContinue) { Text(stringResource(R.string.next)) }
        }
        if (state.canSayNone) {
            OutlinedButton(onClick = actions.onNone) { Text(stringResource(R.string.fixed_none)) }
        }
    }
}

/** The saved costs (each turns into its form in place when edited), the total, and any engine refusal. */
@Composable
private fun CostsWithTotal(
    state: FixedCostsUiState,
    actions: FixedCostsActions,
) {
    val form = state.form
    state.costs.forEach { cost ->
        key(cost.id) {
            // The edit form opens in place of the card that was tapped, not at the bottom.
            AnimatedContent(
                targetState = form?.takeIf { it.id == cost.id },
                // Animate only when the form opens or closes; typing must not restart it.
                contentKey = { it != null },
                label = "cost ${cost.id}",
            ) { editing ->
                if (editing != null) {
                    FixedCostFormCard(
                        form = editing,
                        title = stringResource(R.string.editing_title, cost.name),
                        monthly = state.formMonthly,
                        incomes = state.incomes,
                        actions = actions,
                    )
                } else {
                    FixedCostCard(
                        cost,
                        state.setAside?.perCostPaise?.get(cost.id),
                        payerName(cost, state.incomes),
                        actions,
                    )
                }
            }
        }
    }
    state.setAside?.takeIf { state.costs.isNotEmpty() }?.let { aside ->
        Text(
            text = stringResource(R.string.fixed_total, Rupees.format(aside.totalPaise)),
            style = MaterialTheme.typography.titleMedium,
        )
    }
    if (state.setAsideFailed) {
        Text(text = stringResource(R.string.fixed_total_failed), color = MaterialTheme.colorScheme.error)
    }
}

/** The income a cost is paid from, shown only when there is a choice (FR-9, FR-11). */
private fun payerName(
    cost: FixedCost,
    incomes: List<IncomeSource>,
): String? {
    if (incomes.size < 2) return null
    val payer = incomes.firstOrNull { it.id == cost.paidFromIncomeId } ?: incomes.firstOrNull { it.paysFixedCosts }
    return payer?.name
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PresetChooser(actions: FixedCostsActions) {
    Text(text = stringResource(R.string.fixed_add), style = MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        FixedCostPreset.entries.forEach { preset ->
            AssistChip(onClick = { actions.onPreset(preset) }, label = { Text(stringResource(preset.labelRes())) })
        }
        AssistChip(onClick = actions.onCustom, label = { Text(stringResource(R.string.fixed_custom)) })
    }
}

@Composable
private fun FixedCostCard(
    cost: FixedCost,
    monthlyPaise: Long?,
    payerName: String?,
    actions: FixedCostsActions,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
            Text(text = cost.name, style = MaterialTheme.typography.titleMedium)
            Text(
                text =
                    stringResource(
                        R.string.fixed_summary,
                        Rupees.format(cost.amountPaise),
                        stringResource(repeatLabelRes(cost.repeatMonths)),
                        cost.dueDay,
                    ),
                style = MaterialTheme.typography.bodyMedium,
            )
            // FR-12: a cost that is not monthly shows what is set aside each month.
            if (cost.repeatMonths > 1 && monthlyPaise != null) {
                Text(
                    stringResource(R.string.fixed_set_aside, Rupees.format(monthlyPaise)),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            payerName?.let {
                Text(
                    stringResource(R.string.fixed_paid_from, it),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                TextButton(onClick = { actions.onEdit(cost) }) { Text(stringResource(R.string.edit)) }
                TextButton(onClick = { actions.onDelete(cost.id) }) { Text(stringResource(R.string.remove)) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FixedCostFormCard(
    form: FixedCostForm,
    title: String,
    monthly: FormMonthly?,
    incomes: List<IncomeSource>,
    actions: FixedCostsActions,
) {
    val defaultName = form.preset?.let { stringResource(it.labelRes()) }.orEmpty()
    FormFrame(title = title) {
        OutlinedTextField(
            value = form.name,
            onValueChange = { text -> actions.onFormChange { it.copy(name = text) } },
            label = { Text(stringResource(R.string.fixed_name)) },
            placeholder = { if (defaultName.isNotEmpty()) Text(defaultName) },
            supportingText = { ProblemOrHint(form.problems, setOf(InputProblem.NameMissing), hint = null) },
            isError = InputProblem.NameMissing in form.problems,
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        RupeeField(
            value = form.amount,
            label = stringResource(R.string.fixed_amount),
            problems =
                form.problems.filter {
                    it == InputProblem.AmountNotPositive ||
                        it == InputProblem.AmountTooLarge
                },
            onChange = { text -> actions.onFormChange { it.copy(amount = text) } },
        )
        // FR-12: a cost paid every few months is read as a monthly amount here,
        // before it is saved, so "every year" is never mistaken for "a month".
        MonthlyHint(form, monthly)
        OutlinedTextField(
            value = form.dueDay,
            onValueChange = { text ->
                actions.onFormChange { it.copy(dueDay = text.filter(Char::isDigit).take(2)) }
            },
            label = { Text(stringResource(R.string.fixed_due_day)) },
            supportingText = { ProblemOrHint(form.problems, setOf(InputProblem.DueDayOutOfRange), hint = null) },
            isError = InputProblem.DueDayOutOfRange in form.problems,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
        Text(text = stringResource(R.string.fixed_repeat), style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            FixedCost.REPEAT_MONTHS.sorted().forEach { months ->
                ChoiceChip(
                    selected = form.repeatMonths == months,
                    onClick = { actions.onFormChange { it.copy(repeatMonths = months) } },
                    label = stringResource(repeatLabelRes(months)),
                )
            }
        }
        if (incomes.size > 1) PayerChooser(form, incomes, actions)
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Button(onClick = { actions.onFormSave(defaultName) }) { Text(stringResource(R.string.save)) }
            TextButton(onClick = actions.onFormCancel) { Text(stringResource(R.string.cancel)) }
        }
    }
}

/** Shown only for the amount and period now on the form: a late answer is dropped. */
@Composable
private fun MonthlyHint(
    form: FixedCostForm,
    monthly: FormMonthly?,
) {
    val fits =
        monthly != null &&
            monthly.repeatMonths == form.repeatMonths &&
            monthly.amountPaise == Rupees.parse(form.amount)
    if (fits && monthly != null) {
        Text(
            text =
                stringResource(
                    R.string.fixed_monthly_hint,
                    Rupees.format(monthly.amountPaise),
                    stringResource(repeatLabelRes(monthly.repeatMonths)),
                    Rupees.format(monthly.monthlyPaise),
                ),
            style = MaterialTheme.typography.bodyMedium,
        )
    }
}

/** FR-11: which income pays this cost; defaults to the one that pays the fixed costs (FR-9). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun PayerChooser(
    form: FixedCostForm,
    incomes: List<IncomeSource>,
    actions: FixedCostsActions,
) {
    val chosen = form.paidFromIncomeId ?: incomes.firstOrNull { it.paysFixedCosts }?.id
    Text(text = stringResource(R.string.fixed_paid_from_label), style = MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        incomes.forEach { income ->
            ChoiceChip(
                selected = chosen == income.id,
                onClick = { actions.onFormChange { it.copy(paidFromIncomeId = income.id) } },
                label = income.name,
            )
        }
    }
}

@Preview(showBackground = true)
@Composable
private fun FixedCostsPreview() {
    val rent = FixedCost(1, FixedCostPreset.Rent, "Rent", 1_200_000, dueDay = 5)
    val insurance = FixedCost(2, FixedCostPreset.Insurance, "Insurance", 1_200_000, dueDay = 10, repeatMonths = 12)
    PayPlanTheme {
        FixedCostsScreen(
            FixedCostsUiState(
                costs = listOf(rent, insurance),
                setAside =
                    SetAside(
                        1_300_000,
                        mapOf(
                            1L to 1_200_000L,
                            2L to 100_000L,
                        ),
                    ),
            ),
            FixedCostsActions(),
        )
    }
}
