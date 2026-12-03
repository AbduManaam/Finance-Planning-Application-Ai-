package app.payplan.app.ui.onboarding

import app.payplan.core.data.plan.AgeBand
import app.payplan.core.data.plan.FixedCost
import app.payplan.core.data.plan.Goal
import app.payplan.core.data.plan.IncomeSource
import app.payplan.core.data.plan.Occupation
import app.payplan.core.data.plan.PlanInputsRepository
import app.payplan.core.data.profile.AppLanguage
import app.payplan.core.data.profile.OnboardingStep
import app.payplan.core.data.profile.Profile
import app.payplan.core.data.profile.ProfileRepository
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update

/** In-memory profile for onboarding view model tests. */
class FakeProfileRepository : ProfileRepository {
    val profile =
        MutableStateFlow<Profile?>(
            Profile(language = AppLanguage.English, persona = "pro", dailyFloorPaise = 20_000, appLockEnabled = false),
        )
    var failure: Throwable? = null

    override fun observe(): Flow<Profile?> = profile

    override suspend fun setLanguage(language: AppLanguage) = change { it.copy(language = language) }

    override suspend fun setAppLock(enabled: Boolean) = change { it.copy(appLockEnabled = enabled) }

    override suspend fun setAboutYou(
        ageBand: AgeBand?,
        occupation: Occupation?,
    ) = change { it.copy(ageBand = ageBand, occupation = occupation) }

    override suspend fun setOnboardingStep(step: OnboardingStep) = change { it.copy(onboardingStep = step) }

    override suspend fun setNoFixedCosts(none: Boolean) = change { it.copy(noFixedCosts = none) }

    override suspend fun setPlanPerSource(perSource: Boolean) = change { it.copy(planPerSource = perSource) }

    private fun change(block: (Profile) -> Profile) {
        failure?.let { throw it }
        profile.update { block(checkNotNull(it)) }
    }
}

/** In-memory incomes, fixed costs and goals; mirrors the Room repository's rules. */
class FakePlanInputsRepository : PlanInputsRepository {
    val incomes = MutableStateFlow<List<IncomeSource>>(emptyList())
    private var nextId = 1L

    /** Simulated time per save, to make a second tap land while the first is still saving. */
    var saveDelayMs = 0L
    var failure: Throwable? = null

    override fun incomes(): Flow<List<IncomeSource>> = incomes

    val costs = MutableStateFlow<List<FixedCost>>(emptyList())

    override fun fixedCosts(): Flow<List<FixedCost>> = costs

    /** In priority order, like the DAO's `ORDER BY priority, id`. */
    val goals = MutableStateFlow<List<Goal>>(emptyList())

    override fun goals(): Flow<List<Goal>> = goals

    override suspend fun saveIncome(income: IncomeSource): Long {
        delay(saveDelayMs)
        failure?.let { throw it }
        require(income.validate().isEmpty())
        val id = if (income.id != 0L) income.id else nextId++
        incomes.update { list ->
            val saved = list.filterNot { it.id == id } + income.copy(id = id)
            val sorted = saved.sortedBy { it.id }
            if (income.paysFixedCosts) sorted.map { it.copy(paysFixedCosts = it.id == id) } else sorted
        }
        return id
    }

    override suspend fun deleteIncome(id: Long) = incomes.update { list -> list.filterNot { it.id == id } }

    override suspend fun setFixedCostPayer(id: Long) =
        incomes.update { list ->
            list.map {
                it.copy(
                    paysFixedCosts =
                        it.id == id,
                )
            }
        }

    override suspend fun saveFixedCost(cost: FixedCost): Long {
        delay(saveDelayMs)
        failure?.let { throw it }
        require(cost.validate().isEmpty())
        val id = if (cost.id != 0L) cost.id else nextId++
        costs.update { list -> (list.filterNot { it.id == id } + cost.copy(id = id)).sortedBy { it.id } }
        return id
    }

    override suspend fun deleteFixedCost(id: Long) = costs.update { list -> list.filterNot { it.id == id } }

    override suspend fun saveGoal(goal: Goal): Long {
        delay(saveDelayMs)
        failure?.let { throw it }
        require(goal.validate().isEmpty())
        val id = if (goal.id != 0L) goal.id else nextId++
        goals.update { list ->
            val last = list.maxOfOrNull { it.priority } ?: 0
            val priority =
                when {
                    goal.priority > 0 -> goal.priority
                    else -> list.firstOrNull { it.id == id }?.priority ?: (last + 1)
                }
            (
                list.filterNot {
                    it.id == id
                } + goal.copy(id = id, priority = priority)
            ).sortedWith(compareBy({ it.priority }, { it.id }))
        }
        return id
    }

    override suspend fun deleteGoal(id: Long) = goals.update { list -> list.filterNot { it.id == id } }

    override suspend fun saveGoalFirst(goal: Goal): Long {
        val id = saveGoal(goal)
        setGoalOrder(listOf(id))
        return id
    }

    override suspend fun setGoalOrder(ids: List<Long>) {
        delay(saveDelayMs)
        failure?.let { throw it }
        goals.update { list ->
            val current = list.map { it.id }
            val order = ids.filter { it in current } + current.filterNot { it in ids }
            list.map { it.copy(priority = order.indexOf(it.id) + 1) }.sortedBy { it.priority }
        }
    }
}
