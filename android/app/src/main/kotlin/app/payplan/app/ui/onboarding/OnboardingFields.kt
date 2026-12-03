package app.payplan.app.ui.onboarding

import androidx.annotation.StringRes
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import app.payplan.app.R
import app.payplan.app.ui.common.Rupees
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.GoalPreset
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.InputProblem

// Fields and labels shared by the onboarding screens (M3.2–M3.4).

@Composable
internal fun RupeeField(
    value: String,
    label: String,
    problems: List<InputProblem>,
    onChange: (String) -> Unit,
    @StringRes hint: Int? = null,
) {
    OutlinedTextField(
        value = value,
        onValueChange = { onChange(Rupees.cleanInput(it)) },
        label = { Text(label) },
        prefix = { Text("₹") },
        supportingText = { ProblemOrHint(problems, problems.toSet(), hint) },
        isError = problems.isNotEmpty(),
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        modifier = Modifier.fillMaxWidth(),
    )
}

@Composable
internal fun ProblemOrHint(
    problems: List<InputProblem>,
    relevant: Set<InputProblem>,
    @StringRes hint: Int?,
) {
    val problem = problems.firstOrNull { it in relevant }
    when {
        problem != null -> Text(stringResource(problem.messageRes()))
        hint != null -> Text(stringResource(hint))
    }
}

@StringRes
internal fun IncomeType.labelRes(): Int =
    when (this) {
        IncomeType.Salary -> R.string.income_type_salary
        IncomeType.Freelance -> R.string.income_type_freelance
        IncomeType.Business -> R.string.income_type_business
        IncomeType.Pension -> R.string.income_type_pension
        IncomeType.Rent -> R.string.income_type_rent
        IncomeType.Allowance -> R.string.income_type_allowance
        IncomeType.Other -> R.string.income_type_other
    }

@StringRes
internal fun IncomeType.hintRes(): Int? =
    when (this) {
        IncomeType.Allowance -> R.string.income_type_allowance_hint
        else -> null
    }

@StringRes
internal fun FixedCostPreset.labelRes(): Int =
    when (this) {
        FixedCostPreset.Rent -> R.string.fixed_preset_rent
        FixedCostPreset.Emi -> R.string.fixed_preset_emi
        FixedCostPreset.Bills -> R.string.fixed_preset_bills
        FixedCostPreset.Insurance -> R.string.fixed_preset_insurance
        FixedCostPreset.PhoneInternet -> R.string.fixed_preset_phone_internet
        FixedCostPreset.SchoolFees -> R.string.fixed_preset_school_fees
        FixedCostPreset.FamilySupport -> R.string.fixed_preset_family_support
    }

/** "Every month", "Every 3 months", "Every year": the engine's set (FixedCost.REPEAT_MONTHS). */
internal val REPEAT_LABELS =
    mapOf(
        1 to R.string.repeat_monthly,
        2 to R.string.repeat_2_months,
        3 to R.string.repeat_3_months,
        6 to R.string.repeat_6_months,
        12 to R.string.repeat_yearly,
    )

@StringRes
internal fun repeatLabelRes(months: Int): Int = REPEAT_LABELS.getValue(months)

@StringRes
internal fun GoalPreset.labelRes(): Int =
    when (this) {
        GoalPreset.EmergencyFund -> R.string.goal_preset_emergency_fund
        GoalPreset.Trip -> R.string.goal_preset_trip
        GoalPreset.Bike -> R.string.goal_preset_bike
        GoalPreset.Phone -> R.string.goal_preset_phone
        GoalPreset.Wedding -> R.string.goal_preset_wedding
        GoalPreset.Course -> R.string.goal_preset_course
    }
