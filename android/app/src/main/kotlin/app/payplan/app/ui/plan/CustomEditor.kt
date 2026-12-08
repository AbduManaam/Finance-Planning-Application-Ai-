package app.payplan.app.ui.plan

import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.hilt.navigation.compose.hiltViewModel
import app.payplan.app.R
import app.payplan.app.ui.common.Rupees
import app.payplan.engine.bridge.EngineRule
import app.payplan.engine.bridge.SplitResult

@Composable
internal fun CustomEditorRoute(
    amount: Long,
    model: CustomEditorViewModel = hiltViewModel(),
) {
    var open by rememberSaveable { mutableStateOf(false) }
    TextButton(onClick = { open = !open }) {
        Text(stringResource(if (open) R.string.editor_close else R.string.editor_open))
    }
    if (open) CustomEditor(amount, model::preview)
}

@Composable
internal fun CustomEditor(
    amount: Long,
    preview: suspend (Long, EngineRule) -> SplitResult,
) {
    var spend by rememberSaveable { mutableStateOf("70") }
    var invest by rememberSaveable { mutableStateOf("15") }
    var save by rememberSaveable { mutableStateOf("15") }
    Text(stringResource(R.string.editor_draft))
    ShareField(R.string.editor_spend, spend) { spend = it }
    ShareField(R.string.editor_invest, invest) { invest = it }
    ShareField(R.string.editor_save, save) { save = it }
    val rule = customRule(spend, invest, save)
    if (rule == null) {
        Text(stringResource(R.string.editor_invalid))
    } else {
        key(amount, rule) {
            val result by produceState<SplitResult?>(null) { value = preview(amount, rule) }
            PreviewAmounts(result)
        }
    }
}

@Composable
private fun PreviewAmounts(result: SplitResult?) {
    when (result) {
        is SplitResult.Ok -> {
            val totals = result.plan.totals
            Text(
                stringResource(
                    R.string.editor_amounts,
                    Rupees.format(totals.spendPaise),
                    Rupees.format(totals.investPaise),
                    Rupees.format(totals.savePaise),
                ),
            )
        }
        is SplitResult.Failed -> Text(stringResource(R.string.rules_engine_failed))
        SplitResult.NotHundredPercent -> Text(stringResource(R.string.editor_invalid))
        null -> Unit
    }
}

@Composable
private fun ShareField(
    label: Int,
    value: String,
    onChange: (String) -> Unit,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(stringResource(label)) },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
    )
}
