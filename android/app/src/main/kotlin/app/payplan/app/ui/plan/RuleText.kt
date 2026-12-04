package app.payplan.app.ui.plan

import androidx.annotation.StringRes
import androidx.compose.material3.AssistChip
import androidx.compose.material3.AssistChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import app.payplan.app.R
import app.payplan.app.plan.RuleOption

/**
 * The words on a rule card: its name, what it is, who it suits and its
 * trade-off (FR-19). Kept apart from the screen's layout so each file stays
 * one job.
 */
@Composable
internal fun Badge(
    @StringRes text: Int,
) {
    AssistChip(
        onClick = {},
        enabled = false,
        label = { Text(stringResource(text)) },
        colors = AssistChipDefaults.assistChipColors(disabledLabelColor = MaterialTheme.colorScheme.primary),
    )
}

@Composable
internal fun Labelled(
    @StringRes label: Int,
    value: String,
) {
    Text(
        text = stringResource(label) + ": " + value,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/**
 * Custom's name carries its own percentages, so its two presets differ on
 * screen. Basis points are a share, not money, so dividing them here breaks
 * no rule; nothing on this screen does arithmetic on an amount.
 */
@Composable
internal fun RuleOption.name(): String =
    when (id) {
        "r50" -> stringResource(R.string.rule_r50_name)
        "r75" -> stringResource(R.string.rule_r75_name)
        "r80" -> stringResource(R.string.rule_r80_name)
        "jars" -> stringResource(R.string.rule_jars_name)
        else ->
            stringResource(
                R.string.rule_custom_name,
                shares.percent(0),
                shares.percent(1),
                shares.percent(2),
            )
    }

private fun List<Int>.percent(index: Int): Int = (getOrElse(index) { 0 }) / BP_PER_PERCENT

@StringRes
internal fun RuleOption.aboutRes(): Int =
    when (id) {
        "r50" -> R.string.rule_r50_about
        "r75" -> R.string.rule_r75_about
        "r80" -> R.string.rule_r80_about
        "jars" -> R.string.rule_jars_about
        else -> R.string.rule_custom_about
    }

@StringRes
internal fun RuleOption.suitsRes(): Int =
    when (id) {
        "r50" -> R.string.rule_r50_suits
        "r75" -> R.string.rule_r75_suits
        "r80" -> R.string.rule_r80_suits
        "jars" -> R.string.rule_jars_suits
        else -> R.string.rule_custom_suits
    }

@StringRes
internal fun RuleOption.tradeoffRes(): Int =
    when (id) {
        "r50" -> R.string.rule_r50_tradeoff
        "r75" -> R.string.rule_r75_tradeoff
        "r80" -> R.string.rule_r80_tradeoff
        "jars" -> R.string.rule_jars_tradeoff
        else -> R.string.rule_custom_tradeoff
    }

private const val BP_PER_PERCENT = 100
