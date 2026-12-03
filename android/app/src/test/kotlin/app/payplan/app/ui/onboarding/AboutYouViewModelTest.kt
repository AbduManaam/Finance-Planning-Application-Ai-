package app.payplan.app.ui.onboarding

import app.payplan.app.MainDispatcherRule
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.profile.OnboardingStep
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.io.IOException

/** FR-6, FR-79, Q-I. */
class AboutYouViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val profiles = FakeProfileRepository()
    private val vm by lazy { AboutYouViewModel(profiles) }

    @Test
    fun answersAreSavedAndOnboardingMovesToIncome() {
        vm.chooseAgeBand(AgeBand.From25To34)
        vm.chooseOccupation(Occupation.Salaried)
        vm.next()
        val profile = profiles.profile.value!!
        assertEquals(AgeBand.From25To34, profile.ageBand)
        assertEquals(Occupation.Salaried, profile.occupation)
        assertEquals(OnboardingStep.Income, profile.onboardingStep)
    }

    @Test
    fun oneAnswerIsEnoughToContinue() {
        assertFalse("nothing chosen: Next waits (Skip is the way past)", vm.state.value.canContinue)
        vm.chooseOccupation(Occupation.Student)
        assertTrue(vm.state.value.canContinue)
    }

    @Test
    fun skippingStoresNothingAndMovesOn() {
        vm.chooseAgeBand(AgeBand.From18To24) // chosen, then skipped anyway
        vm.skip()
        val profile = profiles.profile.value!!
        assertNull(profile.ageBand)
        assertNull(profile.occupation)
        assertEquals(OnboardingStep.Income, profile.onboardingStep)
    }

    @Test
    fun underEighteenCannotContinueOrSkip() {
        vm.chooseUnder18()
        vm.chooseOccupation(Occupation.Student)
        assertTrue(vm.state.value.under18)
        assertFalse(vm.state.value.canContinue)
        vm.next()
        vm.skip()
        assertEquals("Q-I: PayPlan is 18+ for now", OnboardingStep.AboutYou, profiles.profile.value!!.onboardingStep)
    }

    @Test
    fun choosingAnAgeBandAfterUnderEighteenClearsTheMessage() {
        vm.chooseUnder18()
        vm.chooseAgeBand(AgeBand.From18To24)
        assertFalse(vm.state.value.under18)
    }

    @Test
    fun aStorageFailureIsShownNotACrash() {
        profiles.failure = IOException("disk full")
        vm.skip()
        assertTrue(vm.state.value.saveFailed)
    }

    @Test
    fun comingBackShowsTheSavedAnswersAndSkipKeepsThem() {
        profiles.profile.value =
            profiles.profile.value!!.copy(ageBand = AgeBand.From25To34, occupation = Occupation.Salaried)
        assertEquals(AgeBand.From25To34, vm.state.value.ageBand)
        assertEquals(Occupation.Salaried, vm.state.value.occupation)

        vm.skip()
        val profile = profiles.profile.value!!
        assertEquals("Skip after Back must not erase answers", AgeBand.From25To34, profile.ageBand)
        assertEquals(OnboardingStep.Income, profile.onboardingStep)
    }

    @Test
    fun theSaveErrorClearsWhenTheNextSaveSucceeds() {
        profiles.failure = IOException("disk full")
        vm.skip()
        assertTrue(vm.state.value.saveFailed)
        profiles.failure = null
        vm.skip()
        assertFalse(vm.state.value.saveFailed)
    }
}
