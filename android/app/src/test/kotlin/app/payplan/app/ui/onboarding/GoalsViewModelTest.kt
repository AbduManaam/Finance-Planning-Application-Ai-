package app.payplan.app.ui.onboarding

import app.payplan.app.MainDispatcherRule
import app.payplan.app.plan.FixedCostMath
import app.payplan.app.plan.SetAside
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.GoalPreset
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.data.profile.OnboardingStep
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.YearMonth
import java.time.ZoneId
import java.time.ZoneOffset

/** FR-14, FR-15 and the FR-79 skip, with the Arjun fixture (CLAUDE.md). */
@OptIn(ExperimentalCoroutinesApi::class)
class GoalsViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val inputs = FakePlanInputsRepository()
    private val profiles =
        FakeProfileRepository().apply {
            profile.value =
                profile.value!!.copy(onboardingStep = OnboardingStep.Goals)
        }

    /** Mid-month, so the phone's zone cannot move it into another month. */
    private val clock = Clock.fixed(Instant.parse("2026-12-15T06:00:00Z"), ZoneOffset.UTC)
    private val thisMonth = YearMonth.now(clock.withZone(ZoneId.systemDefault()))
    private val nextMonth = thisMonth.plusMonths(1).toKey()

    /** Stands in for the engine: monthly = amount ÷ months, emergency fund = 3 × monthly. */
    private val math =
        FixedCostMath { costs ->
            val total = costs.sumOf { it.amountPaise / it.repeatMonths }
            SetAside(total, costs.associate { it.id to it.amountPaise / it.repeatMonths }, 3 * total)
        }

    private fun arjunsFixedCosts() {
        inputs.costs.value =
            listOf(
                FixedCost(1, FixedCostPreset.Rent, "Rent", 1_200_000, 5),
                FixedCost(2, FixedCostPreset.Emi, "EMI", 400_000, 10),
                FixedCost(3, FixedCostPreset.Bills, "Bills", 200_000, 15),
            )
    }

    private fun TestScope.start(): GoalsViewModel =
        GoalsViewModel(inputs, profiles, math, clock).also { vm ->
            backgroundScope.launch(main.dispatcher) { vm.state.collect {} }
        }

    private fun GoalsViewModel.add(
        preset: GoalPreset?,
        name: String,
        target: String,
        month: Int? = null,
    ) {
        openForm(preset = preset)
        updateForm { it.copy(name = name, target = target, targetMonth = month) }
        saveForm(defaultName = name)
    }

    @Test
    fun arjunIsOfferedAnEmergencyFundOfFiftyFourThousand() =
        runTest {
            arjunsFixedCosts()
            val vm = start()
            assertEquals(5_400_000L, vm.state.value.emergencyFundSuggestion)
        }

    @Test
    fun theEmergencyFundGoesFirst() =
        runTest {
            arjunsFixedCosts()
            val vm = start()
            vm.add(GoalPreset.Trip, "Manali", "40000")
            vm.addEmergencyFund("Emergency fund")
            advanceUntilIdle()

            val goals = vm.state.value.goals
            assertEquals(listOf("Emergency fund", "Manali"), goals.map { it.name })
            assertEquals(5_400_000L, goals.first().targetPaise)
            assertNull("no second offer once the fund exists", vm.state.value.emergencyFundSuggestion)
        }

    @Test
    fun noFixedCostsMeansNoSuggestion() =
        runTest {
            val vm = start()
            assertNull(vm.state.value.emergencyFundSuggestion)
        }

    @Test
    fun notNowHidesTheSuggestion() =
        runTest {
            arjunsFixedCosts()
            val vm = start()
            vm.dismissSuggestion()
            assertNull(vm.state.value.emergencyFundSuggestion)
        }

    @Test
    fun aTargetMonthMustBeLaterThanThisMonth() =
        runTest {
            val vm = start()
            vm.add(GoalPreset.Trip, "Manali", "40000", month = thisMonth.toKey())
            assertEquals(listOf(InputProblem.TargetMonthInvalid), vm.form?.problems)

            vm.updateForm { it.copy(targetMonth = nextMonth) }
            vm.saveForm("Manali")
            assertNull(vm.form)
            assertEquals(
                nextMonth,
                inputs.goals.value
                    .single()
                    .targetYearMonth,
            )
        }

    @Test
    fun savedCannotBeMoreThanTheTarget() =
        runTest {
            val vm = start()
            vm.openForm(preset = GoalPreset.Phone)
            vm.updateForm { it.copy(target = "6000", saved = "7000") }
            vm.saveForm("Phone")
            assertEquals(listOf(InputProblem.SavedAboveTarget), vm.form?.problems)
        }

    @Test
    fun aPresetGoalTakesItsNameWhenLeftEmpty() =
        runTest {
            val vm = start()
            vm.openForm(preset = GoalPreset.Bike)
            vm.updateForm { it.copy(target = "90000") }
            vm.saveForm("Bike")
            assertEquals(
                "Bike",
                inputs.goals.value
                    .single()
                    .name,
            )
        }

    @Test
    fun goalsMoveUpAndDown() =
        runTest {
            val vm = start()
            vm.add(null, "A", "1000")
            vm.add(null, "B", "1000")
            vm.add(null, "C", "1000")
            val (a, _, c) = inputs.goals.value

            vm.move(c.id, up = true)
            advanceUntilIdle()
            assertEquals(listOf("A", "C", "B"), inputs.goals.value.map { it.name })

            vm.move(a.id, up = false)
            advanceUntilIdle()
            assertEquals(listOf("C", "A", "B"), inputs.goals.value.map { it.name })

            vm.move(c.id, up = true) // already first: nothing moves
            advanceUntilIdle()
            assertEquals(listOf("C", "A", "B"), inputs.goals.value.map { it.name })
        }

    @Test
    fun editingKeepsTheGoalsPlace() =
        runTest {
            val vm = start()
            vm.add(null, "A", "1000")
            vm.add(null, "B", "1000")
            vm.openForm(goal = inputs.goals.value.first())
            assertEquals("1000", vm.form?.target)
            vm.updateForm { it.copy(target = "2000") }
            vm.saveForm("A")

            assertEquals(listOf("A", "B"), inputs.goals.value.map { it.name })
            assertEquals(
                200_000L,
                inputs.goals.value
                    .first()
                    .targetPaise,
            )
        }

    @Test
    fun skippingWithNoGoalsFinishesOnboarding() =
        runTest {
            val vm = start()
            vm.finish()
            assertEquals(OnboardingStep.Done, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun finishWaitsWhileAFormIsOpen() =
        runTest {
            val vm = start()
            vm.openForm(preset = GoalPreset.Trip)
            vm.finish()
            assertEquals(OnboardingStep.Goals, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun backReturnsToFixedCosts() =
        runTest {
            start().back()
            assertEquals(OnboardingStep.FixedCosts, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun aDoubleTapOnSaveSavesOneGoal() =
        runTest {
            inputs.saveDelayMs = 100
            val vm = start()
            vm.openForm(preset = GoalPreset.Trip)
            vm.updateForm { it.copy(target = "40000") }
            vm.saveForm("Trip")
            vm.saveForm("Trip")
            advanceUntilIdle()
            assertEquals(1, inputs.goals.value.size)
        }

    @Test
    fun removingTheGoalBeingEditedClosesTheForm() =
        runTest {
            val vm = start()
            vm.add(GoalPreset.Trip, "Manali", "40000")
            val manali = inputs.goals.value.single()
            vm.openForm(goal = manali)
            vm.delete(manali.id)
            vm.saveForm("Manali")

            assertNull(vm.form)
            assertTrue("Save must not bring the deleted goal back", inputs.goals.value.isEmpty())
        }

    @Test
    fun aFailedSaveKeepsWhatWasTyped() =
        runTest {
            inputs.failure = java.io.IOException("disk full")
            val vm = start()
            vm.add(GoalPreset.Trip, "Manali", "40000")

            assertTrue(vm.state.value.saveFailed)
            assertEquals("40000", vm.form?.target)
        }

    @Test
    fun quickMovesAreAllKept() =
        runTest {
            val vm = start()
            vm.add(null, "A", "1000")
            vm.add(null, "B", "1000")
            vm.add(null, "C", "1000")
            val c = inputs.goals.value.last()
            inputs.saveDelayMs = 100 // the second tap lands while the first move is still writing
            vm.move(c.id, up = true)
            vm.move(c.id, up = true)
            advanceUntilIdle()
            assertEquals(listOf("C", "A", "B"), inputs.goals.value.map { it.name })
        }

    @Test
    fun aDoubleTapOnAddEmergencyFundAddsOne() =
        runTest {
            arjunsFixedCosts()
            inputs.saveDelayMs = 100
            val vm = start()
            vm.addEmergencyFund("Emergency fund")
            vm.addEmergencyFund("Emergency fund")
            advanceUntilIdle()
            assertEquals(1, inputs.goals.value.size)
        }

    @Test
    fun aFailedFundSaveOffersTheFundAgain() =
        runTest {
            arjunsFixedCosts()
            inputs.failure = java.io.IOException("disk full")
            val vm = start()
            vm.addEmergencyFund("Emergency fund")
            advanceUntilIdle()
            assertTrue(vm.state.value.saveFailed)
            assertEquals(5_400_000L, vm.state.value.emergencyFundSuggestion)
        }

    @Test
    fun removingTheFundOffersItAgain() =
        runTest {
            arjunsFixedCosts()
            val vm = start()
            vm.addEmergencyFund("Emergency fund")
            advanceUntilIdle()
            vm.delete(
                inputs.goals.value
                    .single()
                    .id,
            )
            advanceUntilIdle()
            assertEquals(5_400_000L, vm.state.value.emergencyFundSuggestion)
        }

    @Test
    fun anEditMayKeepAMonthThatHasPassed() =
        runTest {
            val vm = start()
            inputs.saveGoal(
                Goal(
                    preset = GoalPreset.Phone,
                    name = "Phone",
                    targetPaise = 600_000,
                    targetYearMonth =
                        thisMonth.toKey(),
                ),
            )
            vm.openForm(goal = inputs.goals.value.single())
            vm.updateForm { it.copy(name = "New phone") }
            vm.saveForm("Phone")
            assertNull(vm.form)
            assertEquals(
                "New phone",
                inputs.goals.value
                    .single()
                    .name,
            )
        }

    @Test
    fun backWaitsWhileAFormIsOpen() =
        runTest {
            val vm = start()
            vm.openForm(preset = GoalPreset.Trip)
            vm.back()
            assertEquals(OnboardingStep.Goals, profiles.profile.value!!.onboardingStep)
        }
}
