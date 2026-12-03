package app.payplan.app.ui.onboarding

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.GoalPreset
import app.payplan.core.ui.theme.PayPlanTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** M3.4 on a device: FR-14, FR-15, FR-79. */
@RunWith(AndroidJUnit4::class)
class GoalsScreenTest {
    @get:Rule val compose = createComposeRule()

    private val res = InstrumentationRegistry.getInstrumentation().targetContext.resources

    private fun text(id: Int) = res.getString(id)

    private val january2027 = 202701

    @Test
    fun withNoGoalsTheButtonIsSkip() {
        var finished = 0
        compose.setContent {
            PayPlanTheme { GoalsScreen(GoalsUiState(), january2027, GoalsActions(onFinish = { finished++ })) }
        }
        compose.onNodeWithText(text(R.string.goals_finish)).assertDoesNotExist()
        compose.onNodeWithText(text(R.string.goals_skip)).performScrollTo().performClick()
        assertEquals(1, finished)
    }

    @Test
    fun arjunsEmergencyFundIsOfferedAndAdded() {
        val added = mutableListOf<String>()
        compose.setContent {
            PayPlanTheme {
                GoalsScreen(
                    GoalsUiState(emergencyFundSuggestion = 5_400_000),
                    january2027,
                    GoalsActions(onAddEmergencyFund = { added += it }),
                )
            }
        }
        compose.onNodeWithText(res.getString(R.string.goals_fund_body, "₹54,000")).assertIsDisplayed()
        compose.onNodeWithText(text(R.string.goals_fund_add)).performClick()
        assertEquals(listOf(text(R.string.goal_preset_emergency_fund)), added)
    }

    @Test
    fun tappingAPresetReportsIt() {
        val presets = mutableListOf<GoalPreset>()
        compose.setContent {
            PayPlanTheme { GoalsScreen(GoalsUiState(), january2027, GoalsActions(onPreset = { presets += it })) }
        }
        compose.onNodeWithText(text(R.string.goal_preset_trip)).performScrollTo().performClick()
        assertEquals(listOf(GoalPreset.Trip), presets)
    }

    @Test
    fun goalsShowTheirOrderAndTheFirstCannotMoveUp() {
        val moves = mutableListOf<Pair<Long, Boolean>>()
        val goals =
            listOf(
                Goal(1, GoalPreset.EmergencyFund, "Emergency fund", 5_400_000, priority = 1),
                Goal(2, GoalPreset.Trip, "Manali", 4_000_000, targetYearMonth = 202709, priority = 2),
            )
        compose.setContent {
            PayPlanTheme {
                GoalsScreen(
                    GoalsUiState(goals = goals),
                    january2027,
                    GoalsActions(onMove = { id, up ->
                        moves +=
                            id to up
                    }),
                )
            }
        }
        compose.onNodeWithText(res.getString(R.string.goal_card_title, 1, "Emergency fund")).assertIsDisplayed()
        compose
            .onNodeWithText(
                res.getString(R.string.goal_card_title, 2, "Manali"),
            ).performScrollTo()
            .assertIsDisplayed()
        compose.onAllNodesWithText(text(R.string.goal_move_up)).onFirst().assertIsNotEnabled()
        compose
            .onAllNodesWithText(text(R.string.goal_move_up))
            .onLast()
            .performScrollTo()
            .performClick()
        assertEquals(listOf(2L to true), moves)
        compose.onNodeWithText(text(R.string.goals_finish)).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun byAMonthStartsAtTheEarliestMonth() {
        var form = GoalForm(preset = GoalPreset.Trip)
        compose.setContent {
            PayPlanTheme {
                GoalsScreen(
                    GoalsUiState(form = form),
                    january2027,
                    GoalsActions(onFormChange = { form = it(form) }),
                )
            }
        }
        compose.onNodeWithText(text(R.string.month_by_date)).performScrollTo().performClick()
        assertEquals(january2027, form.targetMonth)
    }

    @Test
    fun finishWaitsWhileAFormIsOpen() {
        compose.setContent {
            PayPlanTheme {
                GoalsScreen(
                    GoalsUiState(form = GoalForm(preset = GoalPreset.Trip)),
                    january2027,
                    GoalsActions(),
                )
            }
        }
        compose.onNodeWithText(text(R.string.goals_skip)).performScrollTo().assertIsNotEnabled()
    }
}
