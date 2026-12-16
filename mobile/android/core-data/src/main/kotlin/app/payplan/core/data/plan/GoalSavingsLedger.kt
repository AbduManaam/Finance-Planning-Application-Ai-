package app.payplan.core.data.plan

import app.payplan.core.data.db.GoalContributionEntity
import app.payplan.core.data.db.GoalEntity
import app.payplan.core.data.db.PayPlanDatabase
import java.time.Clock

/**
 * Shared transactional writer for the `goal_contributions` audit ledger and its
 * cached [GoalEntity.savedPaise] balance. Must only be invoked inside an active
 * `db.withTransaction` block.
 */
object GoalSavingsLedger {
    const val MAX_NOTE_LENGTH = 160
    const val DEFAULT_HISTORY_LIMIT = 100

    internal suspend fun recordOpeningInTx(
        db: PayPlanDatabase,
        goal: GoalEntity,
        clock: Clock,
    ) {
        if (goal.savedPaise <= 0L) return
        val now = clock.millis()
        val key = "opening_goal_${goal.id}"
        if (db.goalContributionDao().byIdempotencyKey(key) != null) return
        db.goalContributionDao().insert(
            GoalContributionEntity(
                goalId = goal.id,
                cycleId = null,
                type = GoalContributionType.Opening.key,
                source = GoalContributionSource.Onboarding.key,
                deltaPaise = goal.savedPaise,
                balanceAfterPaise = goal.savedPaise,
                occurredAtEpochMs = now,
                recordedAtEpochMs = now,
                note = null,
                idempotencyKey = key,
                sourceRef = "goal:${goal.id}",
                reversedEntryId = null,
            ),
        )
    }

    internal suspend fun recordChangeInTx(
        db: PayPlanDatabase,
        clock: Clock,
        goalId: Long,
        amountPaise: Long,
        isWithdrawal: Boolean,
        cycleId: Long?,
        occurredAtEpochMs: Long?,
        note: String?,
        idempotencyKey: String?,
        cashImpact: GoalCashImpact = GoalCashImpact.OutsideScope,
    ): GoalLedgerResult {
        val cleanNote = sanitizeNote(note)
        val amountProblem = validateAmount(amountPaise, cleanNote)
        if (amountProblem != null) return GoalLedgerResult.Rejected(amountProblem)

        val delta = if (isWithdrawal) -amountPaise else amountPaise
        val expectedType =
            if (isWithdrawal) GoalContributionType.Withdrawal else GoalContributionType.Contribution

        val existing = checkIdempotency(db, idempotencyKey, goalId, expectedType, delta)
        if (existing != null) return existing

        val goal = db.goalDao().byId(goalId) ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalNotFound)
        if (goal.status != GoalStatus.Active.key) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalArchived)
        }

        val balanceAfter =
            try {
                Math.addExact(goal.savedPaise, delta)
            } catch (_: ArithmeticException) {
                return GoalLedgerResult.Rejected(GoalLedgerProblem.AmountTooLarge)
            }

        if (balanceAfter < 0L) return GoalLedgerResult.Rejected(GoalLedgerProblem.InsufficientSaved)
        if (balanceAfter > goal.targetPaise) return GoalLedgerResult.Rejected(GoalLedgerProblem.SavedAboveTarget)

        val now = clock.millis()
        val resolvedCycleId = resolveCycleId(db, cycleId)
        val row =
            GoalContributionEntity(
                goalId = goal.id,
                cycleId = resolvedCycleId,
                type = expectedType.key,
                source = GoalContributionSource.Manual.key,
                deltaPaise = delta,
                balanceAfterPaise = balanceAfter,
                occurredAtEpochMs = occurredAtEpochMs ?: now,
                recordedAtEpochMs = now,
                note = cleanNote,
                idempotencyKey = idempotencyKey?.trim()?.takeIf { it.isNotEmpty() },
                sourceRef = null,
                reversedEntryId = null,
                cashImpact = cashImpact.key,
            )
        val entryId = db.goalContributionDao().insert(row)
        db.goalDao().setSaved(goal.id, balanceAfter)
        val updatedGoal = goal.copy(savedPaise = balanceAfter).toGoalModel()
        return GoalLedgerResult.Recorded(row.copy(id = entryId).toModel(updatedGoal.name), updatedGoal)
    }

    internal suspend fun reverseInTx(
        db: PayPlanDatabase,
        clock: Clock,
        entryId: Long,
        note: String?,
        idempotencyKey: String?,
    ): GoalLedgerResult {
        val cleanNote = sanitizeNote(note)
        if (cleanNote != null && cleanNote.length > MAX_NOTE_LENGTH) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.NoteTooLong)
        }
        val trimmedKey = idempotencyKey?.trim()?.takeIf { it.isNotEmpty() }
        if (trimmedKey != null) {
            val replay = db.goalContributionDao().byIdempotencyKey(trimmedKey)
            if (replay != null) {
                if (replay.reversedEntryId != entryId || replay.type != GoalContributionType.Correction.key) {
                    return GoalLedgerResult.Rejected(GoalLedgerProblem.IdempotencyConflict)
                }
                val g = db.goalDao().byId(replay.goalId)
                    ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalNotFound)
                return GoalLedgerResult.Duplicate(replay.toModel(g.name), g.toGoalModel())
            }
        }

        val target = db.goalContributionDao().byId(entryId)
            ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.EntryNotFound)
        if (target.source == GoalContributionSource.Reversal.key ||
            db.goalContributionDao().reversalOf(entryId) != null
        ) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.AlreadyReversed)
        }

        val goal = db.goalDao().byId(target.goalId)
            ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalNotFound)
        if (goal.status != GoalStatus.Active.key) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalArchived)
        }

        val delta =
            try {
                Math.negateExact(target.deltaPaise)
            } catch (_: ArithmeticException) {
                return GoalLedgerResult.Rejected(GoalLedgerProblem.AmountTooLarge)
            }
        val balanceAfter =
            try {
                Math.addExact(goal.savedPaise, delta)
            } catch (_: ArithmeticException) {
                return GoalLedgerResult.Rejected(GoalLedgerProblem.AmountTooLarge)
            }
        if (balanceAfter < 0L) return GoalLedgerResult.Rejected(GoalLedgerProblem.InsufficientSaved)
        if (balanceAfter > goal.targetPaise) return GoalLedgerResult.Rejected(GoalLedgerProblem.SavedAboveTarget)

        val now = clock.millis()
        val cycleId = db.cycleDao().latest()?.id ?: target.cycleId
        val row =
            GoalContributionEntity(
                goalId = goal.id,
                cycleId = cycleId,
                type = GoalContributionType.Correction.key,
                source = GoalContributionSource.Reversal.key,
                deltaPaise = delta,
                balanceAfterPaise = balanceAfter,
                occurredAtEpochMs = now,
                recordedAtEpochMs = now,
                note = cleanNote,
                idempotencyKey = trimmedKey,
                sourceRef = "entry:${target.id}",
                reversedEntryId = target.id,
                cashImpact = target.cashImpact,
            )
        val id = db.goalContributionDao().insert(row)
        db.goalDao().setSaved(goal.id, balanceAfter)
        val updatedGoal = goal.copy(savedPaise = balanceAfter).toGoalModel()
        return GoalLedgerResult.Recorded(row.copy(id = id).toModel(updatedGoal.name), updatedGoal)
    }

    internal suspend fun recordRolloverInTx(
        db: PayPlanDatabase,
        clock: Clock,
        cycleId: Long,
        goalId: Long,
        amountPaise: Long,
    ): GoalLedgerResult {
        if (amountPaise <= 0L) return GoalLedgerResult.Rejected(GoalLedgerProblem.AmountNotPositive)
        if (amountPaise > MAX_AMOUNT_PAISE) return GoalLedgerResult.Rejected(GoalLedgerProblem.AmountTooLarge)

        val key = "rollover_cycle_$cycleId"
        val existing = db.goalContributionDao().byIdempotencyKey(key)
        if (existing != null) {
            val g = db.goalDao().byId(existing.goalId)
                ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalNotFound)
            return GoalLedgerResult.Duplicate(existing.toModel(g.name), g.toGoalModel())
        }

        val goal = db.goalDao().byId(goalId) ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalNotFound)
        if (goal.status != GoalStatus.Active.key) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalArchived)
        }
        val balanceAfter =
            try {
                Math.addExact(goal.savedPaise, amountPaise)
            } catch (_: ArithmeticException) {
                return GoalLedgerResult.Rejected(GoalLedgerProblem.AmountTooLarge)
            }
        if (balanceAfter > goal.targetPaise) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.SavedAboveTarget)
        }

        val now = clock.millis()
        val row =
            GoalContributionEntity(
                goalId = goal.id,
                cycleId = cycleId,
                type = GoalContributionType.Rollover.key,
                source = GoalContributionSource.MonthEnd.key,
                deltaPaise = amountPaise,
                balanceAfterPaise = balanceAfter,
                occurredAtEpochMs = now,
                recordedAtEpochMs = now,
                note = null,
                idempotencyKey = key,
                sourceRef = "cycle:$cycleId",
                reversedEntryId = null,
            )
        val id = db.goalContributionDao().insert(row)
        db.goalDao().setSaved(goal.id, balanceAfter)
        val updatedGoal = goal.copy(savedPaise = balanceAfter).toGoalModel()
        return GoalLedgerResult.Recorded(row.copy(id = id).toModel(updatedGoal.name), updatedGoal)
    }

    private suspend fun checkIdempotency(
        db: PayPlanDatabase,
        rawKey: String?,
        goalId: Long,
        type: GoalContributionType,
        delta: Long,
    ): GoalLedgerResult? {
        val key = rawKey?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        val existing = db.goalContributionDao().byIdempotencyKey(key) ?: return null
        if (existing.goalId != goalId || existing.type != type.key || existing.deltaPaise != delta) {
            return GoalLedgerResult.Rejected(GoalLedgerProblem.IdempotencyConflict)
        }
        val g = db.goalDao().byId(goalId) ?: return GoalLedgerResult.Rejected(GoalLedgerProblem.GoalNotFound)
        return GoalLedgerResult.Duplicate(existing.toModel(g.name), g.toGoalModel())
    }

    private suspend fun resolveCycleId(
        db: PayPlanDatabase,
        requestedCycleId: Long?,
    ): Long? {
        if (requestedCycleId == null) return db.cycleDao().latest()?.id
        return db.cycleDao().byId(requestedCycleId)?.id ?: db.cycleDao().latest()?.id
    }

    private fun sanitizeNote(note: String?): String? = note?.trim()?.takeIf { it.isNotEmpty() }

    private fun validateAmount(
        amountPaise: Long,
        cleanNote: String?,
    ): GoalLedgerProblem? =
        when {
            amountPaise <= 0L -> GoalLedgerProblem.AmountNotPositive
            amountPaise > MAX_AMOUNT_PAISE -> GoalLedgerProblem.AmountTooLarge
            cleanNote != null && cleanNote.length > MAX_NOTE_LENGTH -> GoalLedgerProblem.NoteTooLong
            else -> null
        }
}

internal fun GoalContributionEntity.toModel(goalName: String) =
    GoalContribution(
        id = id,
        goalId = goalId,
        goalName = goalName,
        cycleId = cycleId,
        type = GoalContributionType.fromKey(type) ?: GoalContributionType.Correction,
        source = GoalContributionSource.fromKey(source) ?: GoalContributionSource.Manual,
        deltaPaise = deltaPaise,
        balanceAfterPaise = balanceAfterPaise,
        occurredAtEpochMs = occurredAtEpochMs,
        recordedAtEpochMs = recordedAtEpochMs,
        note = note,
        idempotencyKey = idempotencyKey,
        sourceRef = sourceRef,
        reversedEntryId = reversedEntryId,
        cashImpact = GoalCashImpact.fromKey(cashImpact) ?: GoalCashImpact.OutsideScope,
    )

internal fun GoalEntity.toGoalModel() =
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
