package app.payplan.app.ui.onboarding

import androidx.annotation.StringRes
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.payplan.app.R
import app.payplan.app.ui.common.ChoiceChip
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

@Composable
fun AboutYouRoute(viewModel: AboutYouViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    AboutYouScreen(
        state = state,
        actions =
            AboutYouActions(
                onAgeBand = viewModel::chooseAgeBand,
                onUnder18 = viewModel::chooseUnder18,
                onOccupation = viewModel::chooseOccupation,
                onNext = viewModel::next,
                onSkip = viewModel::skip,
            ),
    )
}

data class AboutYouActions(
    val onAgeBand: (AgeBand) -> Unit = {},
    val onUnder18: () -> Unit = {},
    val onOccupation: (Occupation) -> Unit = {},
    val onNext: () -> Unit = {},
    val onSkip: () -> Unit = {},
)

/** Onboarding step 1 (FR-6): age band and occupation; both optional (FR-79), under-18 blocked (Q-I). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun AboutYouScreen(
    state: AboutYouState,
    actions: AboutYouActions,
    modifier: Modifier = Modifier,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        Text(text = stringResource(R.string.about_you_title), style = MaterialTheme.typography.headlineMedium)
        Text(text = stringResource(R.string.about_you_body), style = MaterialTheme.typography.bodyLarge)

        Text(text = stringResource(R.string.about_you_age), style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            ChoiceChip(
                selected = state.under18,
                onClick = actions.onUnder18,
                label = stringResource(R.string.age_under_18),
            )
            AgeBand.entries.forEach { band ->
                ChoiceChip(
                    selected = state.ageBand == band,
                    onClick = { actions.onAgeBand(band) },
                    label = stringResource(band.labelRes()),
                )
            }
        }
        AnimatedVisibility(visible = state.under18) {
            Text(
                text = stringResource(R.string.about_you_under_18),
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.error,
            )
        }

        Text(text = stringResource(R.string.about_you_occupation), style = MaterialTheme.typography.titleMedium)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Occupation.entries.forEach { occupation ->
                ChoiceChip(
                    selected = state.occupation == occupation,
                    onClick = { actions.onOccupation(occupation) },
                    label = stringResource(occupation.labelRes()),
                )
            }
        }

        if (state.saveFailed) {
            Text(text = stringResource(R.string.save_failed), color = MaterialTheme.colorScheme.error)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(Spacing.sm)) {
            Button(onClick = actions.onNext, enabled = state.canContinue) { Text(stringResource(R.string.next)) }
            TextButton(onClick = actions.onSkip, enabled = !state.under18) { Text(stringResource(R.string.skip)) }
        }
    }
}

@StringRes
private fun AgeBand.labelRes(): Int =
    when (this) {
        AgeBand.From18To24 -> R.string.age_18_24
        AgeBand.From25To34 -> R.string.age_25_34
        AgeBand.From35To44 -> R.string.age_35_44
        AgeBand.From45To59 -> R.string.age_45_59
        AgeBand.From60 -> R.string.age_60_plus
    }

@StringRes
private fun Occupation.labelRes(): Int =
    when (this) {
        Occupation.Student -> R.string.occupation_student
        Occupation.FirstJob -> R.string.occupation_first_job
        Occupation.Salaried -> R.string.occupation_salaried
        Occupation.Freelancer -> R.string.occupation_freelancer
        Occupation.Family -> R.string.occupation_family
        Occupation.Retired -> R.string.occupation_retired
        Occupation.Other -> R.string.occupation_other
    }

@Preview(showBackground = true)
@Composable
private fun AboutYouPreview() {
    PayPlanTheme {
        AboutYouScreen(AboutYouState(ageBand = AgeBand.From25To34, occupation = Occupation.Salaried), AboutYouActions())
    }
}
