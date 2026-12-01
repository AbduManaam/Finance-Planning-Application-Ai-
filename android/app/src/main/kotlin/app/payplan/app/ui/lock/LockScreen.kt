package app.payplan.app.ui.lock

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.lifecycle.compose.LifecycleResumeEffect
import app.payplan.app.R
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

/**
 * Shown instead of every other screen while the app lock is on and not yet
 * unlocked (FR-3). [onAsk] runs each time the screen resumes ("reopening the
 * app asks for unlock"); the caller ignores it while a prompt is open. The
 * button ([onUnlockTap]) asks again after the user cancelled.
 */
@Composable
fun LockScreen(
    onAsk: () -> Unit,
    onUnlockTap: () -> Unit,
    modifier: Modifier = Modifier,
) {
    LifecycleResumeEffect(Unit) {
        onAsk()
        onPauseOrDispose { }
    }
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(
            text = stringResource(R.string.app_name),
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.primary,
        )
        Text(text = stringResource(R.string.lock_title), style = MaterialTheme.typography.titleLarge)
        Button(onClick = onUnlockTap) { Text(stringResource(R.string.lock_unlock)) }
    }
}

@Preview(showBackground = true)
@Composable
private fun LockScreenPreview() {
    PayPlanTheme { LockScreen(onAsk = {}, onUnlockTap = {}) }
}
