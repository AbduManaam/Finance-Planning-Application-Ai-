package app.payplan.app.ui.onboarding

import androidx.annotation.StringRes
import app.payplan.app.R
import app.payplan.core.data.plan.InputProblem

/** The message a field shows for each validation problem (M3 onboarding screens). */
@StringRes
fun InputProblem.messageRes(): Int =
    when (this) {
        InputProblem.NameMissing -> R.string.problem_name_missing
        InputProblem.AmountNotPositive -> R.string.problem_amount_not_positive
        InputProblem.AmountTooLarge -> R.string.problem_amount_too_large
        InputProblem.PayDayMissing, InputProblem.PayDayOutOfRange -> R.string.problem_pay_day
        InputProblem.MinimumNegative -> R.string.problem_minimum_negative
        InputProblem.MinimumAboveEstimate -> R.string.problem_minimum_above_estimate
        InputProblem.MinimumOnMonthlyIncome -> R.string.problem_minimum_on_monthly
        InputProblem.DueDayOutOfRange -> R.string.problem_due_day
        InputProblem.RepeatNotSupported -> R.string.problem_repeat
        InputProblem.SavedNegative -> R.string.problem_saved_negative
        InputProblem.SavedAboveTarget -> R.string.problem_saved_above_target
        InputProblem.TargetMonthInvalid -> R.string.problem_target_month
    }
