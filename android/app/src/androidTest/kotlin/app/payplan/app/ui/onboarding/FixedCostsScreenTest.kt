package app.payplan.app.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
}
