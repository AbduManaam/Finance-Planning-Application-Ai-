package app.payplan.mobile.store

import app.payplan.core.data.ledger.Cycle
import app.payplan.core.data.ledger.CycleRepository
import app.payplan.core.data.ledger.CycleStart
import app.payplan.core.data.ledger.MonthClose
import app.payplan.core.data.ledger.MonthReview
import app.payplan.core.data.ledger.Spend
import app.payplan.core.data.ledger.SpendRepository
import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.plan.PlanChangeReason
import app.payplan.core.data.plan.PlanChangeResult
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.plan.PlanRepository
import app.payplan.core.data.plan.PlanVersion
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import app.payplan.core.data.security.DatabaseKeyUnavailable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.runTest
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.time.Instant
import java.time.LocalDate

class PayPlanStoreTest {
    private val profiles = FakeProfiles()
    private val inputs = FakeInputs()
    private val plans = FakePlans()
    private val spends = FakeSpends()
    private val cycles = FakeCycles()
    private val store = PayPlanStore(profiles, inputs, plans, spends, cycles)

    private suspend fun call(
        method: String,
        request: String = "{}",
    ) = JSONObject(store.call(method, request))

    @Test
    fun `profile is null before the language is chosen, then has defaults`() =
        runTest {
            assertTrue(call("profile.get").isNull("result"))
            call("profile.setLanguage", """{"language":"ml"}""")
            val p = call("profile.get").getJSONObject("result")
            assertEquals("ml", p.getString("language"))
            assertEquals(20_000L, p.getLong("dailyFloorPaise"))
            assertEquals("about_you", p.getString("onboardingStep"))
            assertTrue(p.isNull("ageBand"))
        }

    @Test
    fun `about you accepts skipped answers and rejects unknown keys`() =
        runTest {
            call("profile.setLanguage", """{"language":"en"}""")
            call("profile.setAboutYou", """{"ageBand":"25_34","occupation":null}""")
            assertEquals(AgeBand.From25To34, profiles.value!!.ageBand)
            assertEquals(null, profiles.value!!.occupation)
            assertEquals("bad_request", errorCode(call("profile.setAboutYou", """{"ageBand":"17","occupation":"student"}""")))
        }

    @Test
    fun `a valid income is saved with exact paise`() =
        runTest {
            val r =
                call(
                    "inputs.saveIncome",
                    """{"income":{"type":"salary","name":"Salary","amountPaise":4500000,"frequency":"monthly","payDay":1,"paysFixedCosts":true}}""",
                )
            assertEquals(1L, r.getJSONObject("result").getLong("id"))
            assertEquals(4_500_000L, inputs.incomes.value.single().amountPaise)
            val listed = call("inputs.incomes").getJSONArray("result").getJSONObject(0)
            assertEquals(4_500_000L, listed.getLong("amountPaise"))
            assertTrue(listed.isNull("minimumPaise"))
        }

    @Test
    fun `an invalid income returns its problems and is not saved`() =
        runTest {
            val r =
                call(
                    "inputs.saveIncome",
                    """{"income":{"type":"salary","name":" ","amountPaise":0,"frequency":"monthly"}}""",
                )
            val problems = r.getJSONObject("result").getJSONArray("problems").let { a -> (0 until a.length()).map(a::getString) }
            assertEquals(listOf("NameMissing", "AmountNotPositive", "PayDayMissing"), problems)
            assertTrue(inputs.incomes.value.isEmpty())
        }

    @Test
    fun `fractional paise are a bad request, never rounded`() =
        runTest {
            val r =
                call(
                    "inputs.saveFixedCost",
                    """{"cost":{"preset":"rent","name":"Rent","amountPaise":1200000.5,"dueDay":5}}""",
                )
            assertEquals("bad_request", errorCode(r))
            assertTrue(inputs.costs.value.isEmpty())
        }

    @Test
    fun `goals keep their order`() =
        runTest {
            call("inputs.saveGoal", """{"goal":{"preset":"trip","name":"Manali","targetPaise":4000000,"targetYearMonth":202706}}""")
            call("inputs.saveGoalFirst", """{"goal":{"preset":"emergency_fund","name":"Emergency","targetPaise":5400000}}""")
            val names = call("inputs.goals").getJSONArray("result").let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("name") } }
            assertEquals(listOf("Emergency", "Manali"), names)
        }

    @Test
    fun `choosing a rule returns the saved version, then refuses a second change today`() =
        runTest {
            val planId = call("plan.id").getJSONObject("result").getLong("planId")
            val split = """{"buckets":[]}"""
            val first =
                call(
                    "plan.choose",
                    JSONObject()
                        .put("planId", planId)
                        .put("rule", "r75")
                        .put("splitJson", split)
                        .put("reason", "next_month")
                        .put("effectiveFrom", "2027-01-01")
                        .toString(),
                ).getJSONObject("result")
            val saved = first.getJSONObject("saved")
            assertEquals(split, saved.getString("splitJson"))
            assertEquals("2027-01-01", saved.getString("effectiveFrom"))
            val second =
                call(
                    "plan.choose",
                    """{"planId":$planId,"rule":"r50","splitJson":"{}","reason":"mid_month","effectiveFrom":"2027-01-01"}""",
                ).getJSONObject("result")
            assertEquals("2026-12-10", second.getJSONObject("alreadyChangedToday").getString("nextAllowedOn"))
        }

    @Test
    fun `a bad date is a bad request`() =
        runTest {
            val r = call("plan.choose", """{"planId":1,"rule":"r75","splitJson":"{}","reason":"next_month","effectiveFrom":"Jan"}""")
            assertEquals("bad_request", errorCode(r))
        }

    @Test
    fun `unknown method and malformed request are reported`() =
        runTest {
            assertEquals("unknown_method", errorCode(call("nope")))
            assertEquals("bad_request", errorCode(call("profile.get", "[1]")))
        }

    @Test
    fun `a lost key is reported as key_unavailable, never as an empty profile`() =
        runTest {
            profiles.failWith = DatabaseKeyUnavailable("gone")
            assertEquals("key_unavailable", errorCode(call("profile.get")))
        }

    @Test
    fun `storage failures hide their message`() =
        runTest {
            profiles.failWith = IOException("/data/user/0/in.payplan.app/databases/payplan.db: disk full")
            val e = call("profile.get").getJSONObject("error")
            assertEquals("storage", e.getString("code"))
            assertEquals("storage failure", e.getString("message"))
        }

    @Test
    fun `programming errors are not swallowed`() {
        profiles.failWith = IllegalStateException("bug")
        assertThrows(IllegalStateException::class.java) { kotlinx.coroutines.runBlocking { store.call("profile.get", "{}") } }
    }

    @Test
    fun `a spend is saved exactly and listed by date`() =
        runTest {
            val spend =
                """{"spend":{"amountPaise":20050,"bucketName":"Spend","bucketKind":"spend",""" +
                    """"category":"Food","note":null,"spentOn":"2026-12-10","source":"manual"}}"""
            assertEquals(1L, call("ledger.addSpend", spend).getJSONObject("result").getLong("id"))
            val list = call("ledger.spends", """{"from":"2026-12-01","to":"2026-12-31"}""").getJSONArray("result")
            assertEquals(1, list.length())
            assertEquals(20050L, list.getJSONObject(0).getLong("amountPaise"))
            assertTrue(list.getJSONObject(0).isNull("note"))
            assertEquals(0, call("ledger.spends", """{"from":"2027-01-01","to":"2027-01-31"}""").getJSONArray("result").length())
            call("ledger.deleteSpend", """{"id":1}""")
            assertTrue(spends.rows.isEmpty())
        }

    @Test
    fun `a bad spend returns problems or bad_request and saves nothing`() =
        runTest {
            val zero =
                """{"spend":{"amountPaise":0,"bucketName":" ","bucketKind":"spend",""" +
                    """"category":null,"note":null,"spentOn":"2026-12-10","source":"manual"}}"""
            val problems = call("ledger.addSpend", zero).getJSONObject("result").getJSONArray("problems")
            assertEquals(listOf("AmountNotPositive", "BucketMissing"), (0 until problems.length()).map(problems::getString))
            val fraction = zero.replace("\"amountPaise\":0", "\"amountPaise\":1.5")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", fraction)))
            val kind = zero.replace("\"spend\",\"category", "\"fun\",\"category")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", kind)))
            val day = zero.replace("2026-12-10", "10/12/2026")
            assertEquals("bad_request", errorCode(call("ledger.addSpend", day)))
            assertTrue(spends.rows.isEmpty())
        }

    @Test
    fun `a month is started once per pay date and read back`() =
        runTest {
            assertTrue(call("cycle.current").isNull("result"))
            val dec = """{"scheduled":"2026-12-01","start":"2026-12-01","end":"2026-12-31","partial":false}"""
            val started = call("cycle.start", dec).getJSONObject("result").getJSONObject("started")
            assertEquals("2026-12-31", started.getString("end"))
            assertTrue(call("cycle.start", dec).getJSONObject("result").has("alreadyStarted"))
            assertEquals("2026-12-01", call("cycle.current").getJSONObject("result").getString("start"))
            assertEquals("bad_request", errorCode(call("cycle.start", dec.replace("2026-12-31", "2026-11-30"))))
            assertEquals("bad_request", errorCode(call("cycle.start", """{"scheduled":"1 Dec","start":"2026-12-01","end":"2026-12-31","partial":false}""")))
        }

    @Test
    fun `a month is closed once, and a goal rollover needs its new saved amount`() =
        runTest {
            val review =
                """{"review":{"cycleId":1,"unspentPaise":31000,"rolloverTo":"save",""" +
                    """"toSavePaise":31000,"toNextSpendPaise":0,"goalId":2},"goalSavedAfter":31000}"""
            assertTrue(call("review.get", """{"cycleId":1}""").isNull("result"))
            val closed = call("review.close", review).getJSONObject("result").getJSONObject("closed")
            assertEquals(31000L, closed.getLong("toSavePaise"))
            assertEquals(31000L, cycles.goalSaved)
            assertTrue(call("review.close", review).getJSONObject("result").has("alreadyClosed"))
            assertEquals("save", call("review.get", """{"cycleId":1}""").getJSONObject("result").getString("rolloverTo"))
            val noAmount = review.replace(""","goalSavedAfter":31000""", "").replace(""""cycleId":1""", """"cycleId":2""")
            assertEquals("bad_request", errorCode(call("review.close", noAmount)))
            val elsewhere = review.replace("\"save\"", "\"elsewhere\"").replace(""""cycleId":1""", """"cycleId":3""")
            assertEquals("bad_request", errorCode(call("review.close", elsewhere)))
            assertTrue(call("cycle.previous").isNull("result"))
        }

    private fun errorCode(envelope: JSONObject) = envelope.getJSONObject("error").getString("code")
}

private class FakeProfiles : ProfileRepository {
    val state = MutableStateFlow<Profile?>(null)
    val value get() = state.value
    var failWith: Exception? = null

    override fun observe(): Flow<Profile?> {
        failWith?.let { throw it }
        return state
    }

    override suspend fun setLanguage(language: AppLanguage) {
        state.value = state.value?.copy(language = language)
            ?: Profile(language, Profile.DEFAULT_PERSONA, Profile.DEFAULT_DAILY_FLOOR_PAISE, appLockEnabled = false)
    }

    override suspend fun setAppLock(enabled: Boolean) = update { it.copy(appLockEnabled = enabled) }

    override suspend fun setAboutYou(
        ageBand: AgeBand?,
        occupation: Occupation?,
    ) = update { it.copy(ageBand = ageBand, occupation = occupation) }

    override suspend fun setOnboardingStep(step: OnboardingStep) = update { it.copy(onboardingStep = step) }

    override suspend fun setNoFixedCosts(none: Boolean) = update { it.copy(noFixedCosts = none) }

    override suspend fun setPlanPerSource(perSource: Boolean) = update { it.copy(planPerSource = perSource) }

    private fun update(change: (Profile) -> Profile) {
        state.value = change(checkNotNull(state.value))
    }
}

private class FakeInputs : PlanInputsRepository {
    val incomes = MutableStateFlow<List<IncomeSource>>(emptyList())
    val costs = MutableStateFlow<List<FixedCost>>(emptyList())
    val goalList = MutableStateFlow<List<Goal>>(emptyList())
    private var nextId = 1L

    override fun incomes(): Flow<List<IncomeSource>> = incomes

    override fun fixedCosts(): Flow<List<FixedCost>> = costs

    override fun goals(): Flow<List<Goal>> = goalList

    override suspend fun saveIncome(income: IncomeSource): Long = (nextId++).also { incomes.value += income.copy(id = it) }

    override suspend fun deleteIncome(id: Long) {
        incomes.value = incomes.value.filterNot { it.id == id }
    }

    override suspend fun setFixedCostPayer(id: Long) {
        incomes.value = incomes.value.map { it.copy(paysFixedCosts = it.id == id) }
    }

    override suspend fun saveFixedCost(cost: FixedCost): Long = (nextId++).also { costs.value += cost.copy(id = it) }

    override suspend fun deleteFixedCost(id: Long) {
        costs.value = costs.value.filterNot { it.id == id }
    }

    override suspend fun saveGoal(goal: Goal): Long = (nextId++).also { goalList.value += goal.copy(id = it) }

    override suspend fun deleteGoal(id: Long) {
        goalList.value = goalList.value.filterNot { it.id == id }
    }

    override suspend fun saveGoalFirst(goal: Goal): Long = (nextId++).also { goalList.value = listOf(goal.copy(id = it)) + goalList.value }

    override suspend fun setGoalOrder(ids: List<Long>) {
        goalList.value = goalList.value.sortedBy { ids.indexOf(it.id).let { i -> if (i < 0) Int.MAX_VALUE else i } }
    }
}

/** Today is 2026-12-09 for these tests. */
private class FakePlans : PlanRepository {
    private val versions = mutableListOf<PlanVersion>()
    private val today = LocalDate.of(2026, 12, 9)

    override suspend fun planId(incomeSourceId: Long?): Long = 1

    override fun currentVersion(planId: Long): Flow<PlanVersion?> = MutableStateFlow(versions.lastOrNull())

    override suspend fun history(planId: Long): List<PlanVersion> = versions.reversed()

    override suspend fun choose(
        planId: Long,
        rule: String,
        splitJson: String,
        reason: PlanChangeReason,
        effectiveFrom: LocalDate,
    ): PlanChangeResult {
        if (reason.countsAsChange && versions.any { it.reason.countsAsChange }) {
            return PlanChangeResult.AlreadyChangedToday(today, today.plusDays(1))
        }
        val v = PlanVersion(versions.size + 1L, planId, rule, splitJson, effectiveFrom, reason, Instant.EPOCH)
        versions += v
        return PlanChangeResult.Saved(v)
    }
}

private class FakeSpends : SpendRepository {
    val rows = mutableListOf<Spend>()

    override suspend fun add(spend: Spend): Long {
        val id = rows.size + 1L
        rows += spend.copy(id = id)
        return id
    }

    override suspend fun between(
        from: LocalDate,
        to: LocalDate,
    ): List<Spend> = rows.filter { it.spentOn in from..to }.sortedByDescending { it.spentOn }

    override suspend fun delete(id: Long) {
        rows.removeAll { it.id == id }
    }
}

private class FakeCycles : CycleRepository {
    var running: Cycle? = null

    override suspend fun current(): Cycle? = running

    override suspend fun start(cycle: Cycle): CycleStart {
        val now = running
        if (now != null && !now.scheduled.isBefore(cycle.scheduled)) return CycleStart.AlreadyStarted(now)
        return CycleStart.Started(cycle.copy(id = 1).also { running = it })
    }

    val reviews = mutableMapOf<Long, MonthReview>()
    var goalSaved: Long? = null

    override suspend fun previous(before: LocalDate?): Cycle? = null

    override suspend fun review(cycleId: Long): MonthReview? = reviews[cycleId]

    override suspend fun close(
        review: MonthReview,
        goalSavedAfter: Long?,
    ): MonthClose {
        reviews[review.cycleId]?.let { return MonthClose.AlreadyClosed(it) }
        goalSaved = goalSavedAfter
        return MonthClose.Closed(review.also { reviews[review.cycleId] = it })
    }
}
