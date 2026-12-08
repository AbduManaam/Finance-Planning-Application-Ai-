package app.payplan.app.ui.plan

import androidx.compose.foundation.layout.Column
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.app.R
import app.payplan.app.plan.RuleChoices
import app.payplan.app.plan.RuleOption
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.engine.bridge.BucketKind
import app.payplan.engine.bridge.EngineAllocation
import app.payplan.engine.bridge.EngineKindTotals
import app.payplan.engine.bridge.EnginePeriod
import app.payplan.engine.bridge.EnginePlan
import app.payplan.engine.bridge.PayPlanEngine
import app.payplan.engine.bridge.SplitResult
import app.payplan.engine.bridge.split
import app.payplan.engine.bridge.toEngineJson
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.time.LocalDate

/** The rules screen's acceptance checks (FR-19, FR-20, FR-21, FR-77). */
@RunWith(AndroidJUnit4::class)
class RulesScreenTest {
    @get:Rule val compose = createComposeRule()

    private val res = InstrumentationRegistry.getInstrumentation().targetContext.resources

    private fun show(
        state: RulesUiState,
        actions: RulesActions = RulesActions({}, {}, {}, {}),
    ) {
        compose.setContent { PayPlanTheme { RulesScreen(state = state, actions = actions) } }
    }

    @Test
    fun everyRuleIsExplainedWithWhoItSuitsAndItsTradeOff() {
        // FR-19 acceptance: all six appear with a short explanation, who it
        // suits and the trade-off. Zero-based is the sixth card.
        show(RulesUiState(loading = false, choices = arjunsChoices()))

        listOf(
            R.string.rule_r50_about,
            R.string.rule_r75_about,
            R.string.rule_r80_about,
            R.string.rule_jars_about,
            R.string.rule_custom_about,
            R.string.rule_zero_about,
        ).forEach { about ->
            compose
                .onAllNodesWithText(res.getString(about))
                .onFirst()
                .performScrollTo()
                .assertIsDisplayed()
        }
        compose.onNodeWithText(suits(R.string.rule_r75_suits)).performScrollTo().assertIsDisplayed()
        compose.onNodeWithText(tradeoff(R.string.rule_zero_tradeoff)).performScrollTo().assertIsDisplayed()
    }

    @Test
    fun theUsersOwnAmountsAreOnTheCard() {
        // FR-20 acceptance: 75·15·10 on ₹27,000 shows ₹20,250 / ₹4,050 /
        // ₹2,700 and ₹675 a day.
        show(RulesUiState(loading = false, choices = arjunsChoices(), openCard = "r75#1"))

        compose
            .onNodeWithText(res.getString(R.string.rules_spend_periods, "₹20,250", "₹4,725", "₹675"))
            .performScrollTo()
            .assertIsDisplayed()
        listOf("Spend — ₹20,250", "Invest — ₹4,050", "Save — ₹2,700").forEach { row ->
            compose.onNodeWithText(row).performScrollTo().assertIsDisplayed()
        }
        compose
            .onNodeWithText(res.getString(R.string.rules_per_day, "₹675"))
            .performScrollTo()
            .assertIsDisplayed()
    }

    @Test
    fun theIncomeAndFixedCostsAddUpToWhatIsPlanned() {
        show(RulesUiState(loading = false, choices = arjunsChoices()))
        compose
            .onNodeWithText(res.getString(R.string.rules_to_plan, "₹45,000", "₹18,000", "₹27,000"))
            .assertIsDisplayed()
    }

    @Test
    fun oneRuleWearsTheRecommendedBadgeAndAnotherCanStillBeChosen() {
        // FR-21 acceptance: the badge is shown and no rule is locked.
        val chosen = mutableListOf<String>()
        show(
            RulesUiState(loading = false, choices = arjunsChoices()),
            RulesActions({}, { chosen += it.id }, {}, {}),
        )

        compose
            .onAllNodesWithText(res.getString(R.string.rules_recommended))
            .assertCountEquals(1)
        // The first card is 50·30·20, which is not the recommended one.
        compose
            .onAllNodesWithText(res.getString(R.string.rules_choose))
            .onFirst()
            .performScrollTo()
            .performClick()
        assertEquals(listOf("r50"), chosen)
    }

    @Test
    fun aSecondChangeTodayIsExplainedWithTheDates() {
        // FR-77 acceptance: a second change on the same day is blocked with a message.
        show(
            RulesUiState(
                loading = false,
                choices = arjunsChoices(),
                changeBlocked =
                    PlanChangeResult.AlreadyChangedToday(
                        lastChangedOn = LocalDate.of(2026, 12, 10),
                        nextAllowedOn = LocalDate.of(2026, 12, 11),
                    ),
            ),
        )
        compose.onNodeWithText(res.getString(R.string.rules_blocked_ok)).assertIsDisplayed()
    }

    @Test
    fun withoutIncomeTheScreenSaysWhatToDoFirst() {
        show(RulesUiState(loading = false, problem = RulesProblem.NoIncome))
        compose.onNodeWithText(res.getString(R.string.rules_no_income)).assertIsDisplayed()
        compose.onAllNodesWithText(res.getString(R.string.rules_choose)).assertCountEquals(0)
    }

    @Test
    fun aShortfallNamesTheAmountMissing() {
        show(RulesUiState(loading = false, problem = RulesProblem.Shortfall, shortfallPaise = 300_000))
        compose.onNodeWithText(res.getString(R.string.rules_shortfall, "₹3,000")).assertIsDisplayed()
    }

    @Test
    fun theChosenRuleIsMarkedAndOffersNoChooseButton() {
        show(RulesUiState(loading = false, choices = arjunsChoices(), chosenRule = "r75"))
        compose.onNodeWithText(res.getString(R.string.rules_chosen)).performScrollTo().assertIsDisplayed()
        // Five percentage cards, one of them already chosen.
        compose.onAllNodesWithText(res.getString(R.string.rules_choose)).assertCountEquals(4)
    }

    @Test
    fun openingACardsAmountsIsAskedForByItsOwnKey() {
        val opened = mutableListOf<String>()
        show(
            RulesUiState(loading = false, choices = arjunsChoices()),
            RulesActions({ opened += it }, {}, {}, {}),
        )
        compose
            .onAllNodesWithText(res.getString(R.string.rules_show_amounts))
            .onFirst()
            .performScrollTo()
            .performClick()
        assertEquals(listOf("r50#0"), opened)
    }

    @Test
    fun onlyTheSavedCustomConfigurationIsChosen() {
        val first = customSeventy().copy(splitJson = requireNotNull(customRule("70", "15", "15")).toEngineJson())
        val second =
            first.copy(
                key = "custom#5",
                shares = listOf(6000, 2000, 2000),
                splitJson = requireNotNull(customRule("60", "20", "20")).toEngineJson(),
            )
        val chosen = mutableListOf<RuleOption>()
        show(
            RulesUiState(
                choices = arjunsChoices().copy(options = listOf(first, second)),
                chosenRule = "custom",
                chosenSplitJson = second.splitJson,
            ),
            RulesActions({}, { chosen += it }, {}, {}),
        )
        compose.onAllNodesWithText(res.getString(R.string.rules_chosen)).assertCountEquals(1)
        compose.onNodeWithText(res.getString(R.string.rules_choose)).performScrollTo().performClick()
        assertEquals(listOf(first), chosen)
    }

    @Test
    fun invalidEditsRemovePreviousEnginePreview() {
        compose.setContent {
            Column {
                CustomEditor(10000) { _, _ ->
                    SplitResult.Ok(EnginePlan(emptyList(), EngineKindTotals(7000, 1500, 1500)))
                }
            }
        }
        val amounts = res.getString(R.string.editor_amounts, "₹70", "₹15", "₹15")
        compose.onNodeWithText(amounts).assertIsDisplayed()
        compose.onNodeWithText(res.getString(R.string.editor_spend)).performTextReplacement("75")
        compose.onNodeWithText(res.getString(R.string.editor_invalid)).assertIsDisplayed()
        compose.onAllNodesWithText(amounts).assertCountEquals(0)
    }

    @Test
    fun editedFractionalSharesUseTheNativeSplitContract() {
        val rule = requireNotNull(customRule("62.25", "0", "37.75"))
        val result = PayPlanEngine().split(40_000, rule) as SplitResult.Ok
        assertEquals(EngineKindTotals(24_900, 0, 15_100), result.plan.totals)
    }

    private fun suits(resId: Int) = res.getString(R.string.rules_suits) + ": " + res.getString(resId)

    private fun tradeoff(resId: Int) = res.getString(R.string.rules_tradeoff) + ": " + res.getString(resId)
}

/** Arjun's ₹27,000 to plan, as the engine answers it (CLAUDE.md fixtures). */
private fun arjunsChoices() =
    RuleChoices(
        incomePaise = 4_500_000,
        monthlyFixedPaise = 1_800_000,
        toPlanPaise = 2_700_000,
        daysInCycle = 30,
        options = listOf(fiftyThirtyTwenty(), seventyFiveFifteenTen(), eightyTwenty(), sixJars(), customSeventy()),
        zeroBasedRecommended = false,
    )

private fun option(
    index: Int,
    id: String,
    buckets: List<EngineAllocation>,
    shares: List<Int>,
    spend: EnginePeriod,
): RuleOption {
    fun total(kind: BucketKind) = buckets.filter { it.kind == kind }.sumOf { it.amountPaise }
    return RuleOption(
        key = "$id#$index",
        id = id,
        buckets = buckets,
        shares = shares,
        totals = EngineKindTotals(total(BucketKind.Spend), total(BucketKind.Invest), total(BucketKind.Save)),
        spend = spend,
        splitJson = """{"id":"$id"}""",
        recommended = false,
    )
}

private fun fiftyThirtyTwenty() =
    option(
        index = 0,
        id = "r50",
        buckets =
            listOf(
                EngineAllocation("Needs", BucketKind.Spend, 1_350_000),
                EngineAllocation("Wants", BucketKind.Spend, 810_000),
                EngineAllocation("Savings", BucketKind.Save, 540_000),
            ),
        shares = listOf(5_000, 3_000, 2_000),
        spend = EnginePeriod(2_160_000, 504_000, 72_000),
    )

private fun seventyFiveFifteenTen() =
    option(
        index = 1,
        id = "r75",
        buckets =
            listOf(
                EngineAllocation("Spend", BucketKind.Spend, 2_025_000),
                EngineAllocation("Invest", BucketKind.Invest, 405_000),
                EngineAllocation("Save", BucketKind.Save, 270_000),
            ),
        shares = listOf(7_500, 1_500, 1_000),
        spend = EnginePeriod(2_025_000, 472_500, 67_500),
    ).copy(recommended = true)

private fun eightyTwenty() =
    option(
        index = 2,
        id = "r80",
        buckets =
            listOf(
                EngineAllocation("Spend", BucketKind.Spend, 2_160_000),
                EngineAllocation("Save", BucketKind.Save, 540_000),
            ),
        shares = listOf(8_000, 2_000),
        spend = EnginePeriod(2_160_000, 504_000, 72_000),
    )

private fun sixJars() =
    option(
        index = 3,
        id = "jars",
        buckets = listOf(EngineAllocation("Necessities", BucketKind.Spend, 1_485_000)),
        shares = listOf(5_500, 1_000, 1_000, 1_000, 1_000, 500),
        spend = EnginePeriod(2_160_000, 504_000, 72_000),
    )

private fun customSeventy() =
    option(
        index = 4,
        id = "custom",
        buckets = listOf(EngineAllocation("Spend", BucketKind.Spend, 1_890_000)),
        shares = listOf(7_000, 1_500, 1_500),
        spend = EnginePeriod(1_890_000, 441_000, 63_000),
    )
