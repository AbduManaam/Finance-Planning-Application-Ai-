package app.payplan.core.data.plan

import androidx.room.withTransaction
import app.payplan.core.data.db.FixedCostEntity
import app.payplan.core.data.db.GoalDao
import app.payplan.core.data.db.GoalEntity
import app.payplan.core.data.db.IncomeSourceEntity
import app.payplan.core.data.db.PayPlanDatabase
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map

/**
 * Incomes, fixed costs and goals (M3). Saving an invalid value is a
 * programming error: screens check `validate()` first and show the problems.
 */
interface PlanInputsRepository {
    fun incomes(): Flow<List<IncomeSource>>

    fun fixedCosts(): Flow<List<FixedCost>>

    /** In priority order: the first is filled first. */
    fun goals(): Flow<List<Goal>>

    /** Adds or updates; returns the id. With [IncomeSource.paysFixedCosts], it becomes the only payer (FR-9). */
    suspend fun saveIncome(income: IncomeSource): Long

    suspend fun deleteIncome(id: Long)

    /** FR-9: makes [id] the only income that pays the fixed costs, without rewriting the income. */
    suspend fun setFixedCostPayer(id: Long)

    suspend fun saveFixedCost(cost: FixedCost): Long

    suspend fun deleteFixedCost(id: Long)

    /** A new goal (priority 0) goes last; an update with priority 0 keeps its place. */
    suspend fun saveGoal(goal: Goal): Long

    suspend fun deleteGoal(id: Long)

    /** FR-15: saves a new goal in first place, in one transaction. */
    suspend fun saveGoalFirst(goal: Goal): Long

    /** FR-14: [ids] in priority order, first filled first. Goals not listed follow them in their current order. */
    suspend fun setGoalOrder(ids: List<Long>)
}

class LocalPlanInputsRepository(
    private val database: suspend () -> PayPlanDatabase,
) : PlanInputsRepository {
    override fun incomes(): Flow<List<IncomeSource>> =
        flow { emitAll(database().incomeSourceDao().observeAll().map { rows -> rows.map { it.toModel() } }) }

    override fun fixedCosts(): Flow<List<FixedCost>> =
        flow { emitAll(database().fixedCostDao().observeAll().map { rows -> rows.map { it.toModel() } }) }

    override fun goals(): Flow<List<Goal>> =
        flow { emitAll(database().goalDao().observeAll().map { rows -> rows.map { it.toModel() } }) }

    override suspend fun saveIncome(income: IncomeSource): Long {
        requireValid(income.validate())
        val db = database()
        return db.withTransaction {
            val dao = db.incomeSourceDao()
            val id = dao.upsert(income.toEntity()).let { if (income.id != 0L) income.id else it }
            if (income.paysFixedCosts) dao.setPayer(id)
            id
        }
    }

    override suspend fun deleteIncome(id: Long) = database().incomeSourceDao().delete(id)

    override suspend fun setFixedCostPayer(id: Long) = database().incomeSourceDao().setPayer(id)

    override suspend fun saveFixedCost(cost: FixedCost): Long {
        requireValid(cost.validate())
        val db = database()
        return db.withTransaction {
            // The paying income may have been deleted meanwhile: keep the cost, unassigned,
            // instead of failing the foreign key (which would read as "data unavailable").
            val payer = cost.paidFromIncomeId?.takeIf { db.incomeSourceDao().exists(it) }
            db.fixedCostDao().upsert(cost.copy(paidFromIncomeId = payer).toEntity()).let {
                if (cost.id !=
                    0L
                ) {
                    cost.id
                } else {
                    it
                }
            }
        }
    }

    override suspend fun deleteFixedCost(id: Long) = database().fixedCostDao().delete(id)

    override suspend fun saveGoal(goal: Goal): Long {
        requireValid(goal.validate())
        val db = database()
        return db.withTransaction {
            val dao = db.goalDao()
            val priority =
                when {
                    goal.priority > 0 -> goal.priority
                    goal.id != 0L -> dao.priorityOf(goal.id) ?: (dao.maxPriority() + 1)
                    else -> dao.maxPriority() + 1
                }
            dao.upsert(goal.copy(priority = priority).toEntity()).let { if (goal.id != 0L) goal.id else it }
        }
    }

    override suspend fun deleteGoal(id: Long) = database().goalDao().delete(id)

    override suspend fun saveGoalFirst(goal: Goal): Long {
        require(goal.id == 0L) { "only a new goal can be saved first" }
        requireValid(goal.validate())
        val db = database()
        return db.withTransaction {
            val dao = db.goalDao()
            val id = dao.upsert(goal.copy(priority = dao.maxPriority() + 1).toEntity())
            renumber(dao, listOf(id))
            id
        }
    }

    override suspend fun setGoalOrder(ids: List<Long>) {
        val db = database()
        db.withTransaction { renumber(db.goalDao(), ids) }
    }

    /** Priorities 1..n: [first] in its order, then every other goal in its current order. */
    private suspend fun renumber(
        dao: GoalDao,
        first: List<Long>,
    ) {
        val current = dao.idsInOrder()
        val order = first.filter { it in current } + current.filterNot { it in first }
        order.forEachIndexed { index, id -> dao.setPriority(id, index + 1) }
    }
}

private fun requireValid(problems: List<InputProblem>) = require(problems.isEmpty()) { "invalid input: $problems" }

private fun IncomeSourceEntity.toModel() =
    IncomeSource(
        id = id,
        type = IncomeType.fromKey(type),
        name = name,
        amountPaise = amountPaise,
        frequency = IncomeFrequency.fromKey(frequency),
        payDay = payDay,
        minimumPaise = minimumPaise,
        paysFixedCosts = paysFixedCosts,
    )

private fun IncomeSource.toEntity() =
    IncomeSourceEntity(
        id = id,
        type = type.key,
        name = name.trim(),
        amountPaise = amountPaise,
        frequency = frequency.key,
        payDay = payDay,
        // FR-8: irregular income always has a minimum, ₹500 unless the user set one.
        minimumPaise =
            if (frequency ==
                IncomeFrequency.Irregular
            ) {
                minimumPaise ?: IncomeSource.DEFAULT_MINIMUM_PAISE
            } else {
                null
            },
        paysFixedCosts = paysFixedCosts,
    )

private fun FixedCostEntity.toModel() =
    FixedCost(
        id = id,
        preset = FixedCostPreset.fromKey(preset),
        name = name,
        amountPaise = amountPaise,
        dueDay = dueDay,
        repeatMonths = repeatMonths,
        paidFromIncomeId = paidFromIncomeId,
        endsOnEpochDay = endsOnEpochDay,
        nextDueYearMonth = nextDueYearMonth,
    )

private fun FixedCost.toEntity() =
    FixedCostEntity(
        id = id,
        preset = preset?.key,
        name = name.trim(),
        amountPaise = amountPaise,
        dueDay = dueDay,
        repeatMonths = repeatMonths,
        paidFromIncomeId = paidFromIncomeId,
        endsOnEpochDay = endsOnEpochDay,
        nextDueYearMonth = if (repeatMonths == 1) null else nextDueYearMonth,
    )

private fun GoalEntity.toModel() =
    Goal(
        id = id,
        preset = GoalPreset.fromKey(preset),
        name = name,
        targetPaise = targetPaise,
        savedPaise = savedPaise,
        targetYearMonth = targetYearMonth,
        priority = priority,
    )

private fun Goal.toEntity() =
    GoalEntity(
        id = id,
        preset = preset?.key,
        name = name.trim(),
        targetPaise = targetPaise,
        savedPaise = savedPaise,
        targetYearMonth = targetYearMonth,
        priority = priority,
    )
