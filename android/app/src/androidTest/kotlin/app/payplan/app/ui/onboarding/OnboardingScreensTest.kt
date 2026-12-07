package app.payplan.app.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.InputProblem
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** M3.2 screens on a device: FR-6, FR-7, FR-8, FR-79, Q-I. */
@RunWith(AndroidJUnit4::class)
class OnboardingScreensTest {
    @get:Rule val compose = createComposeRule()

    private val res = InstrumentationRegistry.getInstrumentation().targetContext.resources

    private fun text(id: Int) = res.getString(id)

    @Test
    fun underEighteenExplainsAndBlocksBothButtons() {
        compose.setContent { PayPlanTheme { AboutYouScreen(AboutYouState(under18 = true), AboutYouActions()) } }
        compose.onNodeWithText(text(R.string.about_you_under_18)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.next)).assertIsNotEnabled()
        compose.onNodeWithText(text(R.string.skip)).assertIsNotEnabled()
    }

    @Test
    fun aboutYouReportsChoicesAndSkip() {
        val bands = mutableListOf<AgeBand>()
        var skipped = 0
        compose.setContent {
            PayPlanTheme {
                AboutYouScreen(AboutYouState(), AboutYouActions(onAgeBand = { bands += it }, onSkip = { skipped++ }))
            }
        }
        compose.onNodeWithText(text(R.string.age_25_34)).performClick()
        compose.onNodeWithText(text(R.string.skip)).assertIsEnabled().performClick()
        assertEquals(listOf(AgeBand.From25To34), bands)
        assertEquals(1, skipped)
    }

    @Test
    fun allowanceIsExplainedBesideIt() {
        compose.setContent {
            PayPlanTheme {
                IncomeScreen(
                    IncomeUiState(form = IncomeForm(type = IncomeType.Allowance)),
                    IncomeActions(),
                )
            }
        }
        compose.onNodeWithText(text(R.string.income_type_allowance_hint)).assertIsDisplayed()
    }

    @Test
    fun formProblemsAreShownBesideTheirFields() {
        val form = IncomeForm(problems = listOf(InputProblem.AmountNotPositive, InputProblem.PayDayOutOfRange))
        compose.setContent { PayPlanTheme { IncomeScreen(IncomeUiState(form = form), IncomeActions()) } }
        compose.onNodeWithText(text(R.string.problem_amount_not_positive)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.problem_pay_day)).assertIsDisplayed()
    }

    @Test
    fun anIncomeIsSummarisedInRupeesAndNextIsEnabled() {
        val salary = IncomeSource(1, IncomeType.Salary, "Salary", 4_500_000, IncomeFrequency.Monthly, payDay = 7)
        compose.setContent { PayPlanTheme { IncomeScreen(IncomeUiState(incomes = listOf(salary)), IncomeActions()) } }
        compose.onNodeWithText(res.getString(R.string.income_summary_monthly, "₹45,000", 7)).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.next)).assertIsEnabled()
    }

    @Test
    fun theWholeChoiceRowIsTappableNotJustTheDot() {
        val salary =
            IncomeSource(
                1,
                IncomeType.Salary,
                "Salary",
                4_500_000,
                IncomeFrequency.Monthly,
                payDay = 7,
                paysFixedCosts = true,
            )
        val rent = IncomeSource(2, IncomeType.Rent, "Rent received", 1_000_000, IncomeFrequency.Monthly, payDay = 1)
        val payers = mutableListOf<Long>()
        compose.setContent {
            PayPlanTheme {
                IncomeScreen(
                    IncomeUiState(incomes = listOf(salary, rent)),
                    IncomeActions(onPayer = { payers += it.id }),
                )
            }
        }
        // The label, not the dot; scrolled into view first, as a user would on a small screen.
        compose.onAllNodesWithText(text(R.string.income_pays_fixed_costs))[1].performScrollTo().performClick()
        assertEquals(listOf(2L), payers)
    }

    @Test
    fun v1NeverAsksWhetherToPlanEachIncomeSeparately() {
        // Q-O: v1 plans all income together, so the question has nothing to
        // switch. It returns at M12 with Plus; see PLAN_MODE_CHOICE_SHOWN.
        val salary = IncomeSource(1, IncomeType.Salary, "Salary", 4_500_000, IncomeFrequency.Monthly, payDay = 7)
        val rent = IncomeSource(2, IncomeType.Rent, "Rent received", 1_000_000, IncomeFrequency.Monthly, payDay = 1)
        compose.setContent {
            PayPlanTheme { IncomeScreen(IncomeUiState(incomes = listOf(salary, rent)), IncomeActions()) }
        }
        compose.onNodeWithText(text(R.string.income_plan_mode)).assertDoesNotExist()
        compose.onNodeWithText(text(R.string.income_plan_per_source)).assertDoesNotExist()
    }

    @Test
    fun theEditFormOpensInPlaceAndIsTitled() {
        val salary = IncomeSource(1, IncomeType.Salary, "Salary", 4_500_000, IncomeFrequency.Monthly, payDay = 7)
        val form = IncomeForm(id = 1, type = IncomeType.Salary, name = "Salary", amount = "45000", payDay = "7")
        compose.setContent {
            PayPlanTheme { IncomeScreen(IncomeUiState(incomes = listOf(salary), form = form), IncomeActions()) }
        }
        compose.onNodeWithText(res.getString(R.string.editing_title, "Salary")).assertIsDisplayed()
        compose.onNodeWithText(res.getString(R.string.income_summary_monthly, "₹45,000", 7)).assertDoesNotExist()
    }

    @Test
    fun aSelectedChipIsMarkedSelected() {
        compose.setContent {
            PayPlanTheme {
                AboutYouScreen(
                    AboutYouState(ageBand = AgeBand.From25To34),
                    AboutYouActions(),
                )
            }
        }
        compose.onNodeWithText(text(R.string.age_25_34)).assertIsSelected()
        compose.onNodeWithText(text(R.string.age_18_24)).assertIsNotSelected()
    }
}
