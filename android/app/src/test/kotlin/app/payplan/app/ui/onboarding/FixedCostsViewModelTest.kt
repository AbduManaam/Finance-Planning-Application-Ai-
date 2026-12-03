package app.payplan.app.ui.onboarding

import app.payplan.app.MainDispatcherRule
import app.payplan.app.plan.FixedCostMath
import app.payplan.app.plan.SetAside
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.data.profile.OnboardingStep
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** FR-10–12 and Q-L option B, with the Arjun fixture (CLAUDE.md). */
class FixedCostsViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val inputs = FakePlanInputsRepository()
    private val profiles = FakeProfileRepository()

    /** Stands in for the engine: sums amount ÷ months, floored to the rupee (engine/fixed.go). */
    private val math =
        FixedCostMath { costs ->
            fun monthly(c: FixedCost) = c.amountPaise / c.repeatMonths / 100 * 100
            SetAside(costs.sumOf { monthly(it) }, costs.associate { it.id to monthly(it) })
        }

    private fun TestScope.start(): FixedCostsViewModel =
        FixedCostsViewModel(inputs, profiles, math).also { vm ->
            backgroundScope.launch(main.dispatcher) { vm.state.collect {} }
        }

    private fun FixedCostsViewModel.add(
        preset: FixedCostPreset,
        amount: String,
        dueDay: String = "5",
        label: String = preset.name,
    ) {
        openForm(preset = preset)
        updateForm { it.copy(amount = amount, dueDay = dueDay) }
        saveForm(defaultName = label)
    }

    @Test
    fun arjunsFixedCostsSetAsideEighteenThousand() =
        runTest {
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000", label = "Rent")
            vm.add(FixedCostPreset.Emi, "4000", label = "EMI")
            vm.add(FixedCostPreset.Bills, "2000", label = "Bills")

            assertEquals(
                listOf("Rent", "EMI", "Bills"),
                vm.state.value.costs
                    .map { it.name },
            )
            assertEquals(
                1_800_000L,
                vm.state.value.setAside
                    ?.totalPaise,
            )
        }

    @Test
    fun aYearlyCostShowsItsMonthlySetAside() =
        runTest {
            // FR-12 acceptance: ₹12,000 yearly shows ₹1,000 a month.
            val vm = start()
            vm.openForm(preset = FixedCostPreset.Insurance)
            vm.updateForm { it.copy(amount = "12000", dueDay = "10", repeatMonths = 12) }
            vm.saveForm("Insurance")

            val id =
                vm.state.value.costs
                    .single()
                    .id
            assertEquals(
                100_000L,
                vm.state.value.setAside
                    ?.perCostPaise
                    ?.get(id),
            )
        }

    @Test
    fun aCustomCostNeedsAName() =
        runTest {
            // FR-11: "Gym ₹1,500, due 20th, monthly".
            val vm = start()
            vm.openForm()
            vm.updateForm { it.copy(amount = "1500", dueDay = "20") }
            vm.saveForm(defaultName = "")
            assertEquals(
                listOf(InputProblem.NameMissing),
                vm.state.value.form
                    ?.problems,
            )

            vm.updateForm { it.copy(name = "Gym") }
            vm.saveForm(defaultName = "")
            assertEquals(
                "Gym",
                inputs.costs.value
                    .single()
                    .name,
            )
            assertNull(
                inputs.costs.value
                    .single()
                    .preset,
            )
        }

    @Test
    fun aDueDayOutsideTheMonthIsRefused() =
        runTest {
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000", dueDay = "0")
            assertEquals(
                listOf(InputProblem.DueDayOutOfRange),
                vm.state.value.form
                    ?.problems,
            )
        }

    @Test
    fun noFixedCostsIsAnAnswerAndMovesToGoals() =
        runTest {
            val vm = start()
            assertTrue(vm.state.value.canSayNone)
            vm.noFixedCosts()
            val profile = profiles.profile.value!!
            assertTrue(profile.noFixedCosts)
            assertEquals(OnboardingStep.Goals, profile.onboardingStep)
        }

    @Test
    fun noFixedCostsIsNotOfferedOnceCostsExist() =
        runTest {
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000")
            assertFalse(vm.state.value.canSayNone)
            vm.noFixedCosts() // checked against storage too
            assertFalse(profiles.profile.value!!.noFixedCosts)
            assertEquals(OnboardingStep.AboutYou, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun nextNeedsACostAndClearsAnEarlierNone() =
        runTest {
            profiles.setNoFixedCosts(true) // said "none" before, came Back, then added rent
            val vm = start()
            vm.next()
            assertEquals("no costs: Next waits", OnboardingStep.AboutYou, profiles.profile.value!!.onboardingStep)

            vm.add(FixedCostPreset.Rent, "12000")
            vm.next()
            assertFalse(profiles.profile.value!!.noFixedCosts)
            assertEquals(OnboardingStep.Goals, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun editingKeepsTheCost() =
        runTest {
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000", label = "Rent")
            vm.openForm(cost = inputs.costs.value.single())
            assertEquals(
                "12000",
                vm.state.value.form
                    ?.amount,
            )
            vm.updateForm { it.copy(amount = "13000") }
            vm.saveForm("Rent")
            assertEquals(
                1_300_000L,
                inputs.costs.value
                    .single()
                    .amountPaise,
            )
        }

    @Test
    fun backReturnsToIncome() =
        runTest {
            start().back()
            assertEquals(OnboardingStep.Income, profiles.profile.value!!.onboardingStep)
        }
}
