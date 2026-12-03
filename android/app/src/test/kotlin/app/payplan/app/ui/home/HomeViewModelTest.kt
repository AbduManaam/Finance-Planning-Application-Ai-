package app.payplan.app.ui.home

import app.payplan.app.MainDispatcherRule
import app.payplan.app.ui.onboarding.FakePlanInputsRepository
import app.payplan.app.ui.onboarding.FakeProfileRepository
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.profile.OnboardingStep
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** FR-79: what onboarding left open is listed on Home. */
@OptIn(ExperimentalCoroutinesApi::class)
class HomeViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val inputs = FakePlanInputsRepository()
    private val profiles =
        FakeProfileRepository().apply {
            profile.value =
                profile.value!!.copy(onboardingStep = OnboardingStep.Done)
        }

    private fun TestScope.start(): HomeViewModel =
        HomeViewModel(profiles, inputs).also { vm ->
            backgroundScope.launch(main.dispatcher) { vm.state.collect {} }
        }

    @Test
    fun everythingSkippedListsAllThree() =
        runTest {
            assertEquals(
                listOf(SetupItem.AboutYou, SetupItem.FixedCosts, SetupItem.Goals),
                start().state.value.finishSetup,
            )
        }

    @Test
    fun noFixedCostsIsAnAnswerNotAGap() =
        runTest {
            profiles.setNoFixedCosts(true)
            profiles.setAboutYou(AgeBand.From25To34, null)
            assertEquals(listOf(SetupItem.Goals), start().state.value.finishSetup)
        }

    @Test
    fun aCompleteSetupListsNothing() =
        runTest {
            profiles.setAboutYou(AgeBand.From25To34, null)
            inputs.costs.value = listOf(FixedCost(1, null, "Rent", 1_200_000, 5))
            inputs.goals.value = listOf(Goal(1, null, "Manali", 4_000_000, priority = 1))
            assertEquals(emptyList<SetupItem>(), start().state.value.finishSetup)
        }

    @Test
    fun openingAnItemReopensItsStep() =
        runTest {
            start().open(SetupItem.FixedCosts)
            assertEquals(OnboardingStep.FixedCosts, profiles.profile.value!!.onboardingStep)
        }
}
