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
import java.time.Clock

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

    /** A new goal (priority 0) goes last; an update keeps existing saved balance cleanly. */
    suspend fun saveGoal(goal: Goal): Long

    /** Validates goal metadata and ledger balance invariants atomically before saving. */
    suspend fun saveGoalChecked(goal: Goal): GoalSaveOutcome

    suspend fun deleteGoal(id: Long)

    /** Soft-archives goals with saved balance/history; deletes unused goals cleanly. */
    suspend fun removeGoal(id: Long): GoalDeleteOutcome

    /** FR-15: saves a new goal in first place, in one transaction. */
    suspend fun saveGoalFirst(goal: Goal): Long

    /** FR-14: [ids] in priority order, first filled first. Goals not listed follow them in their current order. */
    suspend fun setGoalOrder(ids: List<Long>)

    /** Lists immutable ledger history for [goalId] (or all goals when null), newest first. */
    suspend fun goalContributions(
        goalId: Long? = null,
        limit: Int = GoalSavingsLedger.DEFAULT_HISTORY_LIMIT,
    ): List<GoalContribution>

    /** Lists immutable ledger history strictly before ([beforeEpochMs], [beforeId]), newest first. */
    suspend fun goalContributionsBefore(
        goalId: Long? = null,
        limit: Int = GoalSavingsLedger.DEFAULT_HISTORY_LIMIT,
        beforeEpochMs: Long,
        beforeId: Long,
    ): List<GoalContribution> = emptyList()

    /** Recorded net/contributed/withdrawn totals for the running cycle (or [cycleId]). */
    suspend fun currentCycleGoalSummary(
        goalId: Long? = null,
        cycleId: Long? = null,
    ): GoalCycleSummary?

    /** Records external savings added by the user into [goalId]. */
    suspend fun recordGoalSaving(
        goalId: Long,
        amountPaise: Long,
        cycleId: Long? = null,
        occurredAtEpochMs: Long? = null,
        note: String? = null,
        idempotencyKey: String? = null,
        cashImpact: GoalCashImpact = GoalCashImpact.OutsideScope,
    ): GoalLedgerResult

    /** Records savings withdrawn externally by the user from [goalId]. */
    suspend fun recordGoalWithdrawal(
        goalId: Long,
        amountPaise: Long,
        cycleId: Long? = null,
        occurredAtEpochMs: Long? = null,
        note: String? = null,
        idempotencyKey: String? = null,
        cashImpact: GoalCashImpact = GoalCashImpact.OutsideScope,
    ): GoalLedgerResult

    /** Writes an immutable compensating correction reversing [entryId] without deleting history. */
    suspend fun reverseGoalContribution(
        entryId: Long,
        note: String? = null,
        idempotencyKey: String? = null,
    ): GoalLedgerResult
}

class LocalPlanInputsRepository(
    private val database: suspend () -> PayPlanDatabase,
    private val clock: Clock,
) : PlanInputsRepository {
    constructor(database: suspend () -> PayPlanDatabase) : this(database, Clock.systemDefaultZone())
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
        val outcome = saveGoalChecked(goal)
        return when (outcome) {
            is GoalSaveOutcome.Saved -> outcome.id
            is GoalSaveOutcome.Rejected -> requireValid(outcome.problems).let { 0L }
        }
    }

    override suspend fun saveGoalChecked(goal: Goal): GoalSaveOutcome {
        val initialProblems = goal.validate()
        if (initialProblems.isNotEmpty()) return GoalSaveOutcome.Rejected(initialProblems)
        val db = database()
        return db.withTransaction {
            val dao = db.goalDao()
            if (goal.id == 0L) {
                val priority = if (goal.priority > 0) goal.priority else dao.maxPriority() + 1
                val inserted = goal.copy(priority = priority, status = GoalStatus.Active).toEntity()
                val newId = dao.upsert(inserted)
                val persisted = inserted.copy(id = newId)
                GoalSavingsLedger.recordOpeningInTx(db, persisted, clock)
                GoalSaveOutcome.Saved(newId)
            } else {
                val existing = dao.byId(goal.id)
                if (existing != null && existing.status != GoalStatus.Active.key) {
                    return@withTransaction GoalSaveOutcome.Rejected(listOf(InputProblem.GoalArchived))
                }
                val preservedSaved = existing?.savedPaise ?: goal.savedPaise
                if (preservedSaved > goal.targetPaise) {
                    return@withTransaction GoalSaveOutcome.Rejected(listOf(InputProblem.SavedAboveTarget))
                }
                val priority =
                    when {
                        goal.priority > 0 -> goal.priority
                        existing != null -> existing.priority
                        else -> dao.maxPriority() + 1
                    }
                val updated =
                    GoalEntity(
                        id = goal.id,
                        preset = goal.preset?.key,
                        name = goal.name.trim(),
                        targetPaise = goal.targetPaise,
                        savedPaise = preservedSaved,
                        targetYearMonth = goal.targetYearMonth,
                        priority = priority,
                        status = existing?.status ?: GoalStatus.Active.key,
                    )
                dao.upsert(updated)
                if (existing == null && preservedSaved > 0L) {
                    GoalSavingsLedger.recordOpeningInTx(db, updated, clock)
                }
                GoalSaveOutcome.Saved(goal.id)
            }
        }
    }

    override suspend fun deleteGoal(id: Long) {
        removeGoal(id)
    }

    override suspend fun removeGoal(id: Long): GoalDeleteOutcome {
        val db = database()
        return db.withTransaction {
            val dao = db.goalDao()
            val goal = dao.byId(id) ?: return@withTransaction GoalDeleteOutcome.NotFound
            val hasLedger =
                goal.savedPaise > 0L ||
                    db.goalContributionDao().countForGoal(id) > 0 ||
                    dao.reviewCountForGoal(id) > 0
            if (hasLedger) {
                dao.setStatus(id, GoalStatus.Archived.key)
                GoalDeleteOutcome.Archived
            } else {
                dao.delete(id)
                GoalDeleteOutcome.Deleted
            }
        }
    }

    override suspend fun saveGoalFirst(goal: Goal): Long {
        require(goal.id == 0L) { "only a new goal can be saved first" }
        requireValid(goal.validate())
        val db = database()
        return db.withTransaction {
            val dao = db.goalDao()
            val entity = goal.copy(priority = dao.maxPriority() + 1, status = GoalStatus.Active).toEntity()
            val id = dao.upsert(entity)
            GoalSavingsLedger.recordOpeningInTx(db, entity.copy(id = id), clock)
            renumber(dao, listOf(id))
            id
        }
    }

    override suspend fun setGoalOrder(ids: List<Long>) {
        val db = database()
        db.withTransaction { renumber(db.goalDao(), ids) }
    }

    override suspend fun goalContributions(
        goalId: Long?,
        limit: Int,
    ): List<GoalContribution> = queryContributions(goalId, limit, null, null)

    override suspend fun goalContributionsBefore(
        goalId: Long?,
        limit: Int,
        beforeEpochMs: Long,
        beforeId: Long,
    ): List<GoalContribution> = queryContributions(goalId, limit, beforeEpochMs, beforeId)

    private suspend fun queryContributions(
        goalId: Long?,
        limit: Int,
        beforeEpochMs: Long?,
        beforeId: Long?,
    ): List<GoalContribution> {
        val bounded = limit.coerceIn(1, 500)
        val db = database()
        val names = db.goalDao().allIncludingArchived().associate { it.id to it.name }
        val dao = db.goalContributionDao()
        val rows =
            when {
                goalId != null && beforeEpochMs != null && beforeId != null ->
                    dao.forGoalBefore(goalId, beforeEpochMs, beforeId, bounded)
                beforeEpochMs != null && beforeId != null ->
                    dao.recentAllBefore(beforeEpochMs, beforeId, bounded)
                goalId != null ->
                    dao.forGoal(goalId, bounded)
                else ->
                    dao.recentAll(bounded)
            }
        return rows.map { it.toModel(names[it.goalId].orEmpty()) }
    }

    override suspend fun currentCycleGoalSummary(
        goalId: Long?,
        cycleId: Long?,
    ): GoalCycleSummary? {
        val db = database()
        val resolvedCycleId = cycleId ?: db.cycleDao().latest()?.id ?: return null
        val dao = db.goalContributionDao()
        val net = if (goalId == null) dao.netForCycleAll(resolvedCycleId) else dao.netForCycleGoal(resolvedCycleId, goalId)
        val contributed =
            if (goalId == null) dao.contributedForCycleAll(resolvedCycleId) else dao.contributedForCycleGoal(resolvedCycleId, goalId)
        val withdrawn =
            if (goalId == null) dao.withdrawnForCycleAll(resolvedCycleId) else dao.withdrawnForCycleGoal(resolvedCycleId, goalId)
        return GoalCycleSummary(
            cycleId = resolvedCycleId,
            goalId = goalId,
            netPaise = net,
            contributedPaise = contributed,
            withdrawnPaise = withdrawn,
        )
    }

    override suspend fun recordGoalSaving(
        goalId: Long,
        amountPaise: Long,
        cycleId: Long?,
        occurredAtEpochMs: Long?,
        note: String?,
        idempotencyKey: String?,
        cashImpact: GoalCashImpact,
    ): GoalLedgerResult =
        database().let { db ->
            db.withTransaction {
                GoalSavingsLedger.recordChangeInTx(
                    db = db,
                    clock = clock,
                    goalId = goalId,
                    amountPaise = amountPaise,
                    isWithdrawal = false,
                    cycleId = cycleId,
                    occurredAtEpochMs = occurredAtEpochMs,
                    note = note,
                    idempotencyKey = idempotencyKey,
                    cashImpact = cashImpact,
                )
            }
        }

    override suspend fun recordGoalWithdrawal(
        goalId: Long,
        amountPaise: Long,
        cycleId: Long?,
        occurredAtEpochMs: Long?,
        note: String?,
        idempotencyKey: String?,
        cashImpact: GoalCashImpact,
    ): GoalLedgerResult =
        database().let { db ->
            db.withTransaction {
                GoalSavingsLedger.recordChangeInTx(
                    db = db,
                    clock = clock,
                    goalId = goalId,
                    amountPaise = amountPaise,
                    isWithdrawal = true,
                    cycleId = cycleId,
                    occurredAtEpochMs = occurredAtEpochMs,
                    note = note,
                    idempotencyKey = idempotencyKey,
                    cashImpact = cashImpact,
                )
            }
        }

    override suspend fun reverseGoalContribution(
        entryId: Long,
        note: String?,
        idempotencyKey: String?,
    ): GoalLedgerResult =
        database().let { db ->
            db.withTransaction {
                GoalSavingsLedger.reverseInTx(
                    db = db,
                    clock = clock,
                    entryId = entryId,
                    note = note,
                    idempotencyKey = idempotencyKey,
                )
            }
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
        status = GoalStatus.fromKey(status),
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
        status = status.key,
    )
