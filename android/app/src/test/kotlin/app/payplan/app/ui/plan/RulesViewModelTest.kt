package app.payplan.app.ui.plan

import app.payplan.app.MainDispatcherRule
import app.payplan.app.plan.PlanMath
import app.payplan.app.plan.PlanMathResult
import app.payplan.app.plan.RuleChoices
import app.payplan.app.plan.RuleOption
import app.payplan.app.ui.onboarding.FakePlanInputsRepository
import app.payplan.app.ui.onboarding.FakeProfileRepository
import app.payplan.core.data.plan.IncomeFrequency
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.IncomeType
import app.payplan.core.data.plan.PlanChangeReason
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.data.plan.PlanRepository
import app.payplan.core.data.plan.PlanVersion
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.engine.bridge.BucketKind
import app.payplan.engine.bridge.EngineAllocation
import app.payplan.engine.bridge.EngineKindTotals
import app.payplan.engine.bridge.EnginePeriod
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.io.IOException
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/** The rules screen's decisions (FR-19–FR-21, FR-77). */
@OptIn(ExperimentalCoroutinesApi::class)
class RulesViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val inputs = FakePlanInputsRepository()
    private val profiles = FakeProfileRepository()
    private val plans = FakePlanRepository()

    /** Midday mid-month, so no machine's own zone can move the day under the view model. */
    private val clock = Clock.fixed(Instant.parse("2026-12-10T12:00:00Z"), ZoneOffset.UTC)

    private var answer: PlanMathResult = PlanMathResult.Ok(arjunsChoices())
    private val math = PlanMath { _, _, _, _ -> answer }

    private fun viewModel() = RulesViewModel(plans, inputs, profiles, math, clock)

    /** Q-N: the once-a-day limit only starts once onboarding is finished. */
    private fun onboardingFinished() {
        profiles.profile.value = profiles.profile.value!!.copy(onboardingStep = OnboardingStep.Done)
    }

    private fun withSalary() {
        inputs.incomes.value =
            listOf(
                IncomeSource(
                    id = 1,
                    type = IncomeType.Salary,
                    name = "Salary",
                    amountPaise = 4_500_000,
                    frequency = IncomeFrequency.Monthly,
                    payDay = 1,
                    paysFixedCosts = true,
                ),
            )
    }

    @Test
    fun everyRuleIsOfferedWithItsOwnAmounts() =
        runTest {
            withSalary()
            val vm = viewModel()
            val state = vm.state.collecting(this)

            // FR-20 acceptance: 75·15·10 on ₹27,000 → ₹20,250 / ₹4,050 / ₹2,700, ₹675 a day.
            val r75 = state().choices!!.options.single { it.id == "r75" }
            assertEquals(EngineKindTotals(2_025_000, 405_000, 270_000), r75.totals)
            assertEquals(67_500L, r75.spend.dayPaise)
            assertEquals(listOf("r75", "custom", "custom"), state().choices!!.options.map { it.id })
            assertNull("nothing is chosen until the user taps", state().chosenRule)
        }

    @Test
    fun theRecommendedRuleIsMarkedAndTheOthersStayOpen() =
        runTest {
            withSalary()
            val vm = viewModel()
            val state = vm.state.collecting(this)

            // FR-21: one badge, and every rule still choosable.
            val recommended = state().choices!!.options.filter { it.recommended }
            assertEquals(listOf("r75"), recommended.map { it.id })
            vm.choose(state().choices!!.options.last())
            advanceUntilIdle()
            assertEquals("custom", state().chosenRule)
        }

    @Test
    fun theFirstChoiceIsOnboardingAndTheNextIsAChange() =
        runTest {
            withSalary()
            onboardingFinished()
            val vm = viewModel()
            val state = vm.state.collecting(this)

            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()
            assertEquals(listOf(PlanChangeReason.Onboarding), plans.reasons)

            vm.choose(state().choices!!.options.last())
            advanceUntilIdle()
            assertEquals(
                listOf(PlanChangeReason.Onboarding, PlanChangeReason.MidMonth),
                plans.reasons,
            )
        }

    @Test
    fun aSecondChangeTodayIsReportedToTheScreen() =
        runTest {
            withSalary()
            onboardingFinished()
            plans.blockFrom = 1
            val vm = viewModel()
            val state = vm.state.collecting(this)

            // The onboarding choice, then the day's one change, then a refusal.
            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()
            vm.choose(state().choices!!.options[1])
            advanceUntilIdle()
            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()

            // FR-77: the screen is told when the last change was, not just "no".
            assertEquals(LocalDate.of(2026, 12, 10), state().changeBlocked?.lastChangedOn)
            assertEquals(LocalDate.of(2026, 12, 11), state().changeBlocked?.nextAllowedOn)
            assertEquals("the refused rule was not stored", "custom", state().chosenRule)

            vm.dismissBlocked()
            advanceUntilIdle()
            assertNull(state().changeBlocked)
        }

    @Test
    fun everyChoiceMadeDuringOnboardingIsFree() =
        runTest {
            // Q-N: the first choice and every re-choice inside onboarding are
            // stored as onboarding, so none of them spends the day's one change.
            withSalary()
            plans.blockFrom = 1
            val vm = viewModel()
            val state = vm.state.collecting(this)

            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()
            vm.choose(state().choices!!.options.last())
            advanceUntilIdle()
            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()

            assertEquals(List(3) { PlanChangeReason.Onboarding }, plans.reasons)
            assertNull("nothing was refused", state().changeBlocked)
            assertEquals("r75", state().chosenRule)
        }

    @Test
    fun theFirstChangeAfterOnboardingHasTheWholeDay() =
        runTest {
            // Q-N: three re-choices in onboarding, then the plan is activated.
            // That day still has its one change.
            withSalary()
            plans.blockFrom = 1
            val vm = viewModel()
            val state = vm.state.collecting(this)

            repeat(3) {
                vm.choose(state().choices!!.options.first())
                advanceUntilIdle()
            }
            onboardingFinished()
            advanceUntilIdle()

            vm.choose(state().choices!!.options.last())
            advanceUntilIdle()

            assertNull("the first change after activation is allowed", state().changeBlocked)
            assertEquals(PlanChangeReason.MidMonth, plans.reasons.last())
            assertEquals("custom", state().chosenRule)
        }

    @Test
    fun theChosenRuleIsSavedWithTheEnginesOwnSplit() =
        runTest {
            withSalary()
            val vm = viewModel()
            val state = vm.state.collecting(this)

            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()

            // FR-24: what the engine was asked, not a copy made here.
            assertEquals("""{"id":"r75"}""", plans.saved.single().splitJson)
        }

    @Test
    fun onlyOneCardsAmountsAreOpenAtATime() =
        runTest {
            withSalary()
            val vm = viewModel()
            val state = vm.state.collecting(this)

            vm.toggle("r75#0")
            advanceUntilIdle()
            assertEquals("r75#0", state().openCard)
            vm.toggle("custom#1")
            advanceUntilIdle()
            assertEquals("custom#1", state().openCard)
            vm.toggle("custom#1")
            advanceUntilIdle()
            assertNull(state().openCard)
        }

    @Test
    fun withoutIncomeTheScreenSaysSoInsteadOfShowingNothing() =
        runTest {
            answer = PlanMathResult.NoIncome
            val vm = viewModel()
            val state = vm.state.collecting(this)
            assertEquals(RulesProblem.NoIncome, state().problem)
            assertNull(state().choices)
        }

    @Test
    fun aShortfallIsItsOwnMessageWithTheAmount() =
        runTest {
            withSalary()
            // FR-40: fixed costs above the income are not an engine error.
            answer = PlanMathResult.Shortfall(300_000)
            val vm = viewModel()
            val state = vm.state.collecting(this)
            assertEquals(RulesProblem.Shortfall, state().problem)
            assertEquals(300_000L, state().shortfallPaise)
        }

    @Test
    fun anEngineRefusalIsShownAsAFault() =
        runTest {
            withSalary()
            answer = PlanMathResult.Failed
            val vm = viewModel()
            val state = vm.state.collecting(this)
            assertEquals(RulesProblem.EngineFailed, state().problem)
        }

    @Test
    fun aFailedSaveIsReportedAndChangesNothing() =
        runTest {
            withSalary()
            val vm = viewModel()
            val state = vm.state.collecting(this)
            // The database goes unreadable only once the screen is already open.
            plans.failure = IOException("disk full")

            vm.choose(state().choices!!.options.first())
            advanceUntilIdle()

            assertTrue(state().saveFailed)
            assertNull(state().chosenRule)
        }

    /**
     * Keeps a subscriber on the flow for the test's lifetime and hands back its latest value.
     * The collection goes to `backgroundScope`, which `runTest` cancels at the end; a plain
     * `launch` would be a child the test waits on, and no test could ever finish.
     */
    private fun <T> Flow<T>.collecting(scope: TestScope): () -> T {
        var latest: T? = null
        scope.backgroundScope.launch(main.dispatcher) { collect { latest = it } }
        scope.advanceUntilIdle()
        return { checkNotNull(latest) }
    }

    /** In-memory plan versions; mirrors the Room repository's FR-77 guard. */
    private class FakePlanRepository : PlanRepository {
        val saved = mutableListOf<PlanVersion>()
        val reasons get() = saved.map { it.reason }
        private val versions = MutableStateFlow<List<PlanVersion>>(emptyList())

        /** Refuse from this many *changes* on, as a second change on one day would. */
        var blockFrom: Int = Int.MAX_VALUE
        var failure: Throwable? = null

        override suspend fun planId(incomeSourceId: Long?): Long = 1

        override fun currentVersion(planId: Long): Flow<PlanVersion?> = versions.map { it.lastOrNull() }

        override suspend fun history(planId: Long): List<PlanVersion> = versions.value.reversed()

        override suspend fun choose(
            planId: Long,
            rule: String,
            splitJson: String,
            reason: PlanChangeReason,
            effectiveFrom: LocalDate,
        ): PlanChangeResult {
            failure?.let { throw it }
            val changes = reasons.count { it != PlanChangeReason.Onboarding }
            if (reason != PlanChangeReason.Onboarding && changes >= blockFrom) {
                return PlanChangeResult.AlreadyChangedToday(
                    lastChangedOn = effectiveFrom,
                    nextAllowedOn = effectiveFrom.plusDays(1),
                )
            }
            val version =
                PlanVersion(
                    id = saved.size + 1L,
                    planId = planId,
                    rule = rule,
                    splitJson = splitJson,
                    effectiveFrom = effectiveFrom,
                    reason = reason,
                    createdAt = Instant.EPOCH,
                )
            saved += version
            versions.value = saved.toList()
            return PlanChangeResult.Saved(version)
        }
    }
}

/** Arjun's ₹27,000 to plan, as the engine answers it (CLAUDE.md fixtures). */
private fun arjunsChoices() =
    RuleChoices(
        incomePaise = 4_500_000,
        monthlyFixedPaise = 1_800_000,
        toPlanPaise = 2_700_000,
        daysInCycle = 30,
        options =
            listOf(
                RuleOption(
                    key = "r75#0",
                    id = "r75",
                    buckets =
                        listOf(
                            EngineAllocation("Spend", BucketKind.Spend, 2_025_000),
                            EngineAllocation("Invest", BucketKind.Invest, 405_000),
                            EngineAllocation("Save", BucketKind.Save, 270_000),
                        ),
                    shares = listOf(7_500, 1_500, 1_000),
                    totals = EngineKindTotals(2_025_000, 405_000, 270_000),
                    spend = EnginePeriod(2_025_000, 472_500, 67_500),
                    splitJson = """{"id":"r75"}""",
                    recommended = true,
                ),
                RuleOption(
                    key = "custom#1",
                    id = "custom",
                    buckets = listOf(EngineAllocation("Spend", BucketKind.Spend, 1_890_000)),
                    shares = listOf(7_000, 1_500, 1_500),
                    totals = EngineKindTotals(1_890_000, 405_000, 405_000),
                    spend = EnginePeriod(1_890_000, 441_000, 63_000),
                    splitJson = """{"id":"custom"}""",
                    recommended = false,
                ),
                RuleOption(
                    key = "custom#2",
                    id = "custom",
                    buckets = listOf(EngineAllocation("Spend", BucketKind.Spend, 1_620_000)),
                    shares = listOf(6_000, 2_000, 2_000),
                    totals = EngineKindTotals(1_620_000, 540_000, 540_000),
                    spend = EnginePeriod(1_620_000, 378_000, 54_000),
                    splitJson = """{"id":"custom"}""",
                    recommended = false,
                ),
            ),
        zeroBasedRecommended = false,
    )
