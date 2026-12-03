package app.payplan.app.ui.onboarding

import app.payplan.app.MainDispatcherRule
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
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

/** FR-7, FR-8, FR-9 with the Arjun fixture (CLAUDE.md). */
class IncomeViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val inputs = FakePlanInputsRepository()
    private val profiles = FakeProfileRepository()

    private fun TestScope.start(): IncomeViewModel =
        IncomeViewModel(inputs, profiles).also { vm -> backgroundScope.launch(main.dispatcher) { vm.state.collect {} } }

    private fun IncomeViewModel.typeSalary(
        amount: String = "45000",
        payDay: String = "7",
    ) {
        openForm()
        updateForm { it.copy(type = IncomeType.Salary, amount = amount, payDay = payDay) }
    }

    @Test
    fun arjunsSalarySavesAsTheFixedCostPayer() =
        runTest {
            val vm = start()
            vm.typeSalary()
            vm.saveForm(defaultName = "Salary")

            val salary = inputs.incomes.value.single()
            assertEquals(4_500_000L, salary.amountPaise)
            assertEquals(7, salary.payDay)
            assertEquals("Salary", salary.name)
            assertTrue("the first income pays the fixed costs", salary.paysFixedCosts)
            assertNull("the form closes", vm.state.value.form)
        }

    @Test
    fun problemsAreShownAndNothingIsSaved() =
        runTest {
            val vm = start()
            vm.typeSalary(amount = "", payDay = "32")
            vm.saveForm(defaultName = "Salary")

            assertEquals(
                listOf(InputProblem.AmountNotPositive, InputProblem.PayDayOutOfRange),
                vm.state.value.form
                    ?.problems,
            )
            assertTrue(inputs.incomes.value.isEmpty())

            vm.updateForm { it.copy(amount = "45000") }
            assertEquals(
                "typing clears the problems",
                emptyList<InputProblem>(),
                vm.state.value.form
                    ?.problems,
            )
        }

    @Test
    fun irregularIncomeKeepsItsMinimumAndNeedsNoPayDay() =
        runTest {
            val vm = start()
            vm.openForm()
            vm.updateForm {
                it.copy(
                    type = IncomeType.Freelance,
                    frequency = IncomeFrequency.Irregular,
                    amount = "8000",
                    minimum = "5000",
                )
            }
            vm.saveForm(defaultName = "Freelance")

            val freelance = inputs.incomes.value.single()
            assertEquals(800_000L, freelance.amountPaise)
            assertEquals(500_000L, freelance.minimumPaise)
            assertNull(freelance.payDay)
        }

    @Test
    fun aMinimumAboveTheEstimateIsRefused() =
        runTest {
            val vm = start()
            vm.openForm()
            vm.updateForm { it.copy(frequency = IncomeFrequency.Irregular, amount = "400", minimum = "500") }
            vm.saveForm(defaultName = "Freelance")
            assertEquals(
                listOf(InputProblem.MinimumAboveEstimate),
                vm.state.value.form
                    ?.problems,
            )
        }

    @Test
    fun nextNeedsAnIncome() =
        runTest {
            val vm = start()
            assertFalse(vm.state.value.canContinue)
            vm.next()
            assertEquals(OnboardingStep.AboutYou, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun nextMovesToFixedCostsAndPicksASalaryAsPayerIfNoneIsSet() =
        runTest {
            inputs.incomes.value =
                listOf(
                    IncomeSource(
                        1,
                        IncomeType.Freelance,
                        "Freelance",
                        800_000,
                        IncomeFrequency.Irregular,
                        minimumPaise = 500_000,
                    ),
                    IncomeSource(2, IncomeType.Salary, "Salary", 4_500_000, IncomeFrequency.Monthly, payDay = 7),
                )
            val vm = start()
            vm.next()

            assertEquals(
                listOf(2L),
                inputs.incomes.value
                    .filter { it.paysFixedCosts }
                    .map { it.id },
            )
            assertEquals(OnboardingStep.FixedCosts, profiles.profile.value!!.onboardingStep)
        }

    @Test
    fun editingKeepsTheIncomeAndItsPayerFlag() =
        runTest {
            val vm = start()
            vm.typeSalary()
            vm.saveForm("Salary")
            vm.openForm(inputs.incomes.value.single())
            assertEquals(
                "45000",
                vm.state.value.form
                    ?.amount,
            )

            vm.updateForm { it.copy(amount = "50000") }
            vm.saveForm("Salary")
            val salary = inputs.incomes.value.single()
            assertEquals(5_000_000L, salary.amountPaise)
            assertTrue(salary.paysFixedCosts)
        }

    @Test
    fun planModeAndBackAreStored() =
        runTest {
            val vm = start()
            vm.setPlanPerSource(true)
            assertTrue(vm.state.value.planPerSource)
            vm.back()
            assertEquals(OnboardingStep.AboutYou, profiles.profile.value!!.onboardingStep)
        }
}
