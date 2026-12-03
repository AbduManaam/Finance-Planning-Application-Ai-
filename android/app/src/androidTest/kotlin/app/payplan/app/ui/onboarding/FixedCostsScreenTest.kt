package app.payplan.app.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.app.plan.SetAside
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.FixedCostPreset
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** M3.3 on a device: FR-10, FR-12, Q-L. */
@RunWith(AndroidJUnit4::class)
class FixedCostsScreenTest {
    @get:Rule val compose = createComposeRule()

    private val res = InstrumentationRegistry.getInstrumentation().targetContext.resources

    private fun text(id: Int) = res.getString(id)

    @Test
    fun withNoCostsTheOnlyWayOnIsANoneAnswer() {
        var none = 0
        compose.setContent {
            PayPlanTheme {
                FixedCostsScreen(
                    FixedCostsUiState(),
                    FixedCostsActions(onNone = { none++ }),
                )
            }
        }
        compose.onNodeWithText(text(R.string.next)).assertIsNotEnabled()
        compose.onNodeWithText(text(R.string.skip)).assertDoesNotExist()
        compose.onNodeWithText(text(R.string.fixed_none)).performClick()
        assertEquals(1, none)
    }

    @Test
    fun tappingAPresetReportsIt() {
        val presets = mutableListOf<FixedCostPreset>()
        compose.setContent {
            PayPlanTheme {
                FixedCostsScreen(
                    FixedCostsUiState(),
                    FixedCostsActions(onPreset = {
                        presets +=
                            it
                    }),
                )
            }
        }
        compose.onNodeWithText(text(R.string.fixed_preset_rent)).performClick()
        assertEquals(listOf(FixedCostPreset.Rent), presets)
    }

    @Test
    fun aYearlyCostShowsItsMonthlySetAsideAndTheTotal() {
        val insurance = FixedCost(1, FixedCostPreset.Insurance, "Insurance", 1_200_000, dueDay = 10, repeatMonths = 12)
        compose.setContent {
            PayPlanTheme {
                FixedCostsScreen(
                    FixedCostsUiState(costs = listOf(insurance), setAside = SetAside(100_000, mapOf(1L to 100_000L))),
                    FixedCostsActions(),
                )
            }
        }
        compose.onNodeWithText(res.getString(R.string.fixed_set_aside, "₹1,000")).assertIsDisplayed()
        compose.onNodeWithText(res.getString(R.string.fixed_total, "₹1,000")).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.fixed_none)).assertDoesNotExist()
    }

    @Test
    fun theEditFormOpensInPlaceOfTheTappedCard() {
        // Founder's phone check: a form opening at the bottom, below five cards, went unnoticed.
        val rent = FixedCost(1, FixedCostPreset.Rent, "Rent", 1_200_000, dueDay = 5)
        val gym = FixedCost(2, null, "Gym", 150_000, dueDay = 20)
        val editingRent =
            FixedCostForm(id = 1, preset = FixedCostPreset.Rent, name = "Rent", amount = "12000", dueDay = "5")
        compose.setContent {
            PayPlanTheme {
                FixedCostsScreen(
                    FixedCostsUiState(costs = listOf(rent, gym), form = editingRent),
                    FixedCostsActions(),
                )
            }
        }
        compose.onNodeWithText(res.getString(R.string.editing_title, "Rent")).assertIsDisplayed()
        // Rent's card is replaced by its form; Gym's card stays.
        compose
            .onNodeWithText(
                res.getString(R.string.fixed_summary, "₹12,000", text(R.string.repeat_monthly), 5),
            ).assertDoesNotExist()
        compose
            .onNodeWithText(
                res.getString(R.string.fixed_summary, "₹1,500", text(R.string.repeat_monthly), 20),
            ).performScrollTo() // on a small screen the card below the open form is off-screen
            .assertIsDisplayed()
        // While a form is open, no presets and no Next.
        compose.onNodeWithText(text(R.string.fixed_preset_emi)).assertDoesNotExist()
        compose.onNodeWithText(text(R.string.next)).assertIsNotEnabled()
    }

    @Test
    fun theChosenRepeatIsMarkedSelected() {
        val form = FixedCostForm(preset = FixedCostPreset.Insurance, repeatMonths = 12)
        compose.setContent { PayPlanTheme { FixedCostsScreen(FixedCostsUiState(form = form), FixedCostsActions()) } }
        compose.onNodeWithText(text(R.string.repeat_yearly)).assertIsSelected()
        compose.onNodeWithText(text(R.string.repeat_monthly)).assertIsNotSelected()
    }
}
