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
import app.payplan.app.ui.common.ChoiceChip
import app.payplan.app.ui.common.ChoiceRow
import app.payplan.app.ui.common.FormFrame
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

@Composable
fun IncomeRoute(viewModel: IncomeViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    IncomeScreen(
        state = state.copy(form = viewModel.form),
        actions =
            IncomeActions(
                onAdd = { viewModel.openForm() },
                onEdit = viewModel::openForm,
                onDelete = viewModel::delete,
                onFormChange = viewModel::updateForm,
                onFormSave = viewModel::saveForm,
                onFormCancel = viewModel::cancelForm,
                onPayer = viewModel::setPayer,
                onPlanPerSource = viewModel::setPlanPerSource,
                onNext = viewModel::next,
                onBack = viewModel::back,
            ),
    )
}

data class IncomeActions(
    val onAdd: () -> Unit = {},
    val onEdit: (IncomeSource) -> Unit = {},
    val onDelete: (Long) -> Unit = {},
    val onFormChange: ((IncomeForm) -> IncomeForm) -> Unit = {},
    val onFormSave: (defaultName: String) -> Unit = {},
    val onFormCancel: () -> Unit = {},
    val onPayer: (IncomeSource) -> Unit = {},
    val onPlanPerSource: (Boolean) -> Unit = {},
    val onNext: () -> Unit = {},
    val onBack: () -> Unit = {},
)

/** Onboarding step 2: every income, the one that pays fixed costs, and the plan mode (FR-7–9). */
@Composable
fun IncomeScreen(
    state: IncomeUiState,
    actions: IncomeActions,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(text = stringResource(R.string.income_title), style = MaterialTheme.typography.headlineMedium)
        Text(text = stringResource(R.string.income_body), style = MaterialTheme.typography.bodyLarge)

        val form = state.form
        state.incomes.forEach { income ->
            key(income.id) {
                // The edit form opens in place of the card that was tapped, not at the bottom.
                AnimatedContent(
                    targetState = form?.takeIf { it.id == income.id },
                    // Animate only when the form opens or closes; typing must not restart it.
                    contentKey = { it != null },
                    label = "income ${income.id}",
                ) { editing ->
                    if (editing != null) {
                        IncomeFormCard(editing, stringResource(R.string.editing_title, income.name), actions)
                    } else {
                        IncomeCard(income, showPayer = state.incomes.size > 1, actions)
                    }
                }
            }
        }

        // A new income's form opens where the Add button was.
        AnimatedContent(
            targetState = form?.takeIf { it.id == 0L },
            // Animate only when the form opens or closes; typing must not restart it.
            contentKey = { it != null },
            label = "new income",
        ) { adding ->
            if (adding != null) {
                IncomeFormCard(adding, stringResource(R.string.income_new_title), actions)
            } else if (form == null) {
                OutlinedButton(onClick = actions.onAdd) {
                    Text(
                        stringResource(if (state.incomes.isEmpty()) R.string.income_add_first else R.string.income_add),
                    )
                }
            }
        }

        if (PLAN_MODE_CHOICE_SHOWN && state.incomes.size > 1) {
            PlanModeChoice(state.planPerSource, actions.onPlanPerSource)
        }

        AnimatedVisibility(visible = state.saveFailed) {
            Text(text = stringResource(R.string.save_failed), color = MaterialTheme.colorScheme.error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            TextButton(onClick = actions.onBack) { Text(stringResource(R.string.navigate_back)) }
            Button(onClick = actions.onNext, enabled = state.canContinue) { Text(stringResource(R.string.next)) }
        }
    }
}

@Composable
private fun IncomeCard(
    income: IncomeSource,
    showPayer: Boolean,
    actions: IncomeActions,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(modifier = Modifier.padding(Spacing.lg), verticalArrangement = Arrangement.spacedBy(Spacing.xs)) {
            Text(text = income.name, style = MaterialTheme.typography.titleMedium)
            Text(text = summary(income), style = MaterialTheme.typography.bodyMedium)
            income.type.hintRes()?.let { Text(text = stringResource(it), style = MaterialTheme.typography.bodyMedium) }
            if (showPayer) {
                ChoiceRow(
                    selected = income.paysFixedCosts,
                    onClick = { actions.onPayer(income) },
                    label = stringResource(R.string.income_pays_fixed_costs),
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
                TextButton(onClick = { actions.onEdit(income) }) { Text(stringResource(R.string.edit)) }
                TextButton(onClick = { actions.onDelete(income.id) }) { Text(stringResource(R.string.remove)) }
            }
        }
    }
}

@Composable
private fun summary(income: IncomeSource): String =
    when (income.frequency) {
        IncomeFrequency.Monthly ->
            income.payDay?.let {
                stringResource(
                    R.string.income_summary_monthly,
                    Rupees.format(income.amountPaise),
                    it,
                )
            }
                // A monthly income always has a pay day; never invent one for a damaged row.
                ?: stringResource(R.string.income_summary_monthly_no_day, Rupees.format(income.amountPaise))
        IncomeFrequency.Irregular ->
            stringResource(
                R.string.income_summary_irregular,
                Rupees.format(income.amountPaise),
                Rupees.format(income.minimumPaise ?: IncomeSource.DEFAULT_MINIMUM_PAISE),
            )
    }

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun IncomeFormCard(
    form: IncomeForm,
    title: String,
    actions: IncomeActions,
) {
    val defaultName = stringResource(form.type.labelRes())
    FormFrame(title = title) {
        TypeChooser(form, actions)
        OutlinedTextField(
            value = form.name,
            onValueChange = { text -> actions.onFormChange { it.copy(name = text) } },
            label = { Text(stringResource(R.string.income_name)) },
            placeholder = { Text(defaultName) },
            singleLine = true,
            isError = InputProblem.NameMissing in form.problems,
            modifier = Modifier.fillMaxWidth(),
        )
        AmountFields(form, actions)
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Button(onClick = { actions.onFormSave(defaultName) }) { Text(stringResource(R.string.save)) }
            TextButton(onClick = actions.onFormCancel) { Text(stringResource(R.string.cancel)) }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun TypeChooser(
    form: IncomeForm,
    actions: IncomeActions,
) {
    Text(text = stringResource(R.string.income_type), style = MaterialTheme.typography.titleMedium)
    FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        IncomeType.entries.forEach { type ->
            ChoiceChip(
                selected = form.type == type,
                onClick = { actions.onFormChange { it.copy(type = type) } },
                label = stringResource(type.labelRes()),
            )
        }
    }
    // A short explanation beside a type whose name is not self-explanatory (founder: Allowance).
    form.type.hintRes()?.let { Text(text = stringResource(it), style = MaterialTheme.typography.bodyMedium) }
}

/** Monthly or irregular, then the amount and either the pay day or the minimum (FR-7, FR-8). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AmountFields(
    form: IncomeForm,
    actions: IncomeActions,
) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        ChoiceChip(
            selected = form.frequency == IncomeFrequency.Monthly,
            onClick = { actions.onFormChange { it.copy(frequency = IncomeFrequency.Monthly) } },
            label = stringResource(R.string.income_monthly),
        )
        ChoiceChip(
            selected = form.frequency == IncomeFrequency.Irregular,
            onClick = { actions.onFormChange { it.copy(frequency = IncomeFrequency.Irregular) } },
            label = stringResource(R.string.income_irregular),
        )
    }

    val monthly = form.frequency == IncomeFrequency.Monthly
    RupeeField(
        value = form.amount,
        label = stringResource(if (monthly) R.string.income_amount else R.string.income_estimate),
        problems = form.problems.filter { it in AMOUNT_PROBLEMS },
        onChange = { text -> actions.onFormChange { it.copy(amount = text) } },
    )
    if (monthly) {
        OutlinedTextField(
            value = form.payDay,
            onValueChange = { text ->
                actions.onFormChange { it.copy(payDay = text.filter(Char::isDigit).take(2)) }
            },
            label = { Text(stringResource(R.string.income_pay_day)) },
            supportingText = { ProblemOrHint(form.problems, PAY_DAY_PROBLEMS, R.string.income_pay_day_hint) },
            isError = form.problems.any { it in PAY_DAY_PROBLEMS },
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            modifier = Modifier.fillMaxWidth(),
        )
    } else {
        RupeeField(
            value = form.minimum,
            label = stringResource(R.string.income_minimum),
            problems = form.problems.filter { it in MINIMUM_PROBLEMS },
            hint = R.string.income_minimum_hint,
            onChange = { text -> actions.onFormChange { it.copy(minimum = text) } },
        )
    }
}

@Composable
private fun PlanModeChoice(
    perSource: Boolean,
    onChange: (Boolean) -> Unit,
) {
    Text(text = stringResource(R.string.income_plan_mode), style = MaterialTheme.typography.titleMedium)
    ChoiceRow(selected = !perSource, onClick = { onChange(false) }, label = stringResource(R.string.income_plan_one))
    ChoiceRow(
        selected = perSource,
        onClick = { onChange(true) },
        label = stringResource(R.string.income_plan_per_source),
    )
}

/**
 * Whether the user is asked to plan each income separately (FR-9).
 *
 * **False for v1** (Q-O, decided 2026-12-04): all income is planned together
 * in one combined view with one daily safe-to-spend number, so the question
 * has nothing to switch and asking it would promise what v1 does not do. The
 * choice returns with per-income plans in **M12, as a Plus feature**; the
 * screen, the strings, `IncomeActions.onPlanPerSource` and the stored
 * preference are all kept so that restoring it is this flag and the plan
 * builder, not a rewrite.
 *
 * `profile.planPerSource`, which the toggle writes, is **only** that
 * preference. How a plan was actually built is `plans.mode` on the plan row —
 * see `PlanMode` and `LocalPlanRepository.planId`.
 */
private const val PLAN_MODE_CHOICE_SHOWN = false

private val AMOUNT_PROBLEMS = setOf(InputProblem.AmountNotPositive, InputProblem.AmountTooLarge)
private val PAY_DAY_PROBLEMS = setOf(InputProblem.PayDayMissing, InputProblem.PayDayOutOfRange)
private val MINIMUM_PROBLEMS = setOf(InputProblem.MinimumNegative, InputProblem.MinimumAboveEstimate)

@Preview(showBackground = true)
@Composable
private fun IncomePreview() {
    PayPlanTheme {
        IncomeScreen(
            IncomeUiState(
                incomes =
                    listOf(
                        IncomeSource(
                            1,
                            IncomeType.Salary,
                            "Salary",
                            4_500_000,
                            IncomeFrequency.Monthly,
                            7,
                            paysFixedCosts = true,
                        ),
                    ),
                form = IncomeForm(type = IncomeType.Allowance, frequency = IncomeFrequency.Irregular),
            ),
            IncomeActions(),
        )
    }
}
