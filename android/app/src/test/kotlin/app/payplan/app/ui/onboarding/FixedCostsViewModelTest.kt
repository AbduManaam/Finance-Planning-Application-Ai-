package app.payplan.app.ui.onboarding

import app.payplan.app.MainDispatcherRule
import app.payplan.app.plan.FixedCostMath
import app.payplan.app.plan.SetAside
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.data.profile.OnboardingStep
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/** FR-10–12 and Q-L option B, with the Arjun fixture (CLAUDE.md). */
@OptIn(ExperimentalCoroutinesApi::class)
class FixedCostsViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val inputs = FakePlanInputsRepository()
    private val profiles = FakeProfileRepository()

    /** Stands in for the engine: sums amount ÷ months, floored to the rupee (engine/fixed.go). */
    private val math =
        FixedCostMath { costs ->
            fun monthly(c: FixedCost) = c.amountPaise / c.repeatMonths / 100 * 100
            SetAside(
                costs.sumOf { monthly(it) },
                costs.associate { it.id to monthly(it) },
                3 * costs.sumOf { monthly(it) },
            )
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
                vm.form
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
                vm.form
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
                vm.form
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

    @Test
    fun aDoubleTapOnSaveSavesOneCost() =
        runTest {
            inputs.saveDelayMs = 100 // the first save is still running when the second tap lands
            val vm = start()
            vm.openForm(preset = FixedCostPreset.Rent)
            vm.updateForm { it.copy(amount = "12000", dueDay = "5") }
            vm.saveForm("Rent")
            vm.saveForm("Rent")
            advanceUntilIdle()

            assertEquals(1, inputs.costs.value.size)
        }

    @Test
    fun removingTheCostBeingEditedClosesTheForm() =
        runTest {
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000", label = "Rent")
            val rent = inputs.costs.value.single()
            vm.openForm(cost = rent)
            vm.delete(rent.id)
            vm.saveForm("Rent") // nothing to save: the form is gone

            assertNull(vm.form)
            assertTrue("Save must not bring the deleted cost back", inputs.costs.value.isEmpty())
        }

    @Test
    fun aFailedSaveKeepsWhatWasTyped() =
        runTest {
            inputs.failure = java.io.IOException("disk full")
            val vm = start()
            vm.openForm(preset = FixedCostPreset.Rent)
            vm.updateForm { it.copy(amount = "12000", dueDay = "5") }
            vm.saveForm("Rent")

            assertTrue(vm.state.value.saveFailed)
            assertEquals(
                "12000",
                vm.form
                    ?.amount,
            )
        }

    @Test
    fun savingACostClearsAnEarlierNone() =
        runTest {
            profiles.setNoFixedCosts(true)
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000")
            assertFalse(profiles.profile.value!!.noFixedCosts)
        }

    @Test
    fun anEngineRefusalIsShownNotHidden() =
        runTest {
            val refusing = FixedCostsViewModel(inputs, profiles) { null }
            backgroundScope.launch(main.dispatcher) { refusing.state.collect {} }
            refusing.openForm(preset = FixedCostPreset.Rent)
            refusing.updateForm { it.copy(amount = "12000", dueDay = "5") }
            refusing.saveForm("Rent")

            assertTrue(refusing.state.value.setAsideFailed)
        }

    @Test
    fun nextWaitsWhileAFormIsOpen() =
        runTest {
            val vm = start()
            vm.add(FixedCostPreset.Rent, "12000")
            vm.openForm(preset = FixedCostPreset.Emi) // half-typed EMI would be lost
            vm.next()
            assertEquals(OnboardingStep.AboutYou, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun aYearlyAmountIsReadAsAMonthlyOneWhileTyping() =
        runTest {
            // The founder's check: ₹12,000/year must say ₹1,000/month on the form,
            // before the cost is saved.
            val vm = start()
            vm.openForm(preset = FixedCostPreset.Insurance)
            vm.updateForm { it.copy(amount = "12000", repeatMonths = 12) }
            advanceUntilIdle()

            assertEquals(FormMonthly(1_200_000L, 12, 100_000L), vm.formMonthly)
        }

    @Test
    fun aMonthlyCostNeedsNoMonthlyLine() =
        runTest {
            val vm = start()
            vm.openForm(preset = FixedCostPreset.Rent)
            vm.updateForm { it.copy(amount = "12000") }
            advanceUntilIdle()

            assertNull(vm.formMonthly)
        }

    @Test
    fun closingTheFormTakesTheMonthlyLineWithIt() =
        runTest {
            val vm = start()
            vm.openForm(preset = FixedCostPreset.Insurance)
            vm.updateForm { it.copy(amount = "12000", repeatMonths = 12) }
            advanceUntilIdle()
            vm.cancelForm()
            advanceUntilIdle()

            assertNull(vm.formMonthly)
        }

    @Test
    fun aLateAnswerNeverLandsBesideANewerAmount() =
        runTest {
            // The engine answers after the next keystroke: the stale ₹1,000 must not
            // be shown next to ₹24,000, which is ₹2,000 a month.
            val slow =
                FixedCostMath { costs ->
                    kotlinx.coroutines.delay(SLOW_MS)
                    val monthly = costs.sumOf { it.amountPaise / it.repeatMonths / 100 * 100 }
                    SetAside(monthly, costs.associate { it.id to monthly }, 3 * monthly)
                }
            val vm = FixedCostsViewModel(inputs, profiles, slow)
            backgroundScope.launch(main.dispatcher) { vm.state.collect {} }

            vm.openForm(preset = FixedCostPreset.Insurance)
            vm.updateForm { it.copy(amount = "12000", repeatMonths = 12) }
            vm.updateForm { it.copy(amount = "24000") }
            advanceUntilIdle()

            assertEquals(FormMonthly(2_400_000L, 12, 200_000L), vm.formMonthly)
        }

    @Test
    fun typingUpdatesTheFormImmediately() {
        // Snapshot state, no flow round trip: the value is there on the very next read.
        val vm = FixedCostsViewModel(inputs, profiles, math)
        vm.openForm(preset = FixedCostPreset.Rent)
        vm.updateForm { it.copy(amount = "1") }
        vm.updateForm { it.copy(amount = "12") }
        assertEquals("12", vm.form?.amount)
    }

    private companion object {
        const val SLOW_MS = 50L
    }
}
