package app.payplan.app.ui.common

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import app.payplan.app.R
import app.payplan.app.ui.onboarding.toKey
import app.payplan.app.ui.onboarding.yearMonthOf
import app.payplan.core.ui.theme.Spacing
import java.time.format.DateTimeFormatter

/**
 * An optional month (YYYYMM): "No date" or a month from [earliest] on, stepped
 * with ‹ ›. Month names follow the app language.
 */
@Composable
fun MonthPicker(
    month: Int?,
    earliest: Int,
    onChange: (Int?) -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(Spacing.sm)) {
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            ChoiceChip(
                selected = month == null,
                onClick = { onChange(null) },
                label = stringResource(R.string.month_none),
            )
            ChoiceChip(
                selected = month != null,
                onClick = { if (month == null) onChange(earliest) },
                label = stringResource(R.string.month_by_date),
            )
        }
        if (month != null) {
            val locale = LocalConfiguration.current.locales[0]
            val label = yearMonthOf(month).format(DateTimeFormatter.ofPattern("MMM yyyy", locale))
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(Spacing.md),
            ) {
                OutlinedButton(
                    onClick = { onChange(yearMonthOf(month).minusMonths(1).toKey()) },
                    enabled = month > earliest,
                ) { Text(stringResource(R.string.month_earlier)) }
                Text(text = label, style = MaterialTheme.typography.titleMedium)
                OutlinedButton(onClick = { onChange(yearMonthOf(month).plusMonths(1).toKey()) }) {
                    Text(stringResource(R.string.month_later))
                }
            }
        }
    }
}
