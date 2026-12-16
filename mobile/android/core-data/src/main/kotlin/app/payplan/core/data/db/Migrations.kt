package app.payplan.core.data.db

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * Schema 4 → 5: `plans.mode` (Q-O) and `plans.onlyCombined`, the column whose
 * unique index keeps the combined plan single.
 *
 * Written by hand rather than generated because of the `UPDATE` in the middle.
 * SQLite counts NULLs as distinct, so v4's unique index on `incomeSourceId`
 * never stopped a second plan with no income source. `onlyCombined` is `1` on
 * the combined plan and `null` on every per-income plan, so a plain unique
 * index allows any number of the latter and exactly one of the former — the
 * same rule a partial index would express, but one Room declares, creates on a
 * fresh install and validates.
 *
 * The `UPDATE` sets the flag on the **oldest** plan with no income source. A
 * database that somehow holds two of those keeps both rows — no financial
 * record is deleted to make an index fit — and only the first is flagged, so
 * the index can always be created and the app still opens.
 */
val MIGRATION_4_5 =
    object : Migration(4, 5) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL("ALTER TABLE plans ADD COLUMN mode TEXT NOT NULL DEFAULT 'combined'")
            db.execSQL("ALTER TABLE plans ADD COLUMN onlyCombined INTEGER")
            db.execSQL(
                "UPDATE plans SET onlyCombined = 1 WHERE incomeSourceId IS NULL " +
                    "AND id = (SELECT MIN(id) FROM plans WHERE incomeSourceId IS NULL)",
            )
            db.execSQL(
                "CREATE UNIQUE INDEX IF NOT EXISTS `index_plans_onlyCombined` ON `plans` (`onlyCombined`)",
            )
        }
    }

/**
 * Schema 16 -> 17: introduces `goal_contributions` as the authoritative audit
 * ledger for [GoalEntity.savedPaise] and `month_reviews.rolloverConfirmed`.
 *
 * Forward-only data preservation:
 * - Every existing goal retains its exact `savedPaise` balance (zero loss).
 * - Any prior `month_reviews` row with `rolloverTo = 'save' AND toSavePaise > 0`
 *   credited to an existing goal is reconciled once into a `rollover` ledger entry
 *   with `rolloverConfirmed = 1` (using `createdAtEpochMs`, never double-credited later).
 * - Any remaining positive `savedPaise` receives one explicit `opening` (`source = 'migration'`)
 *   entry with `occurredAtEpochMs = NULL` so no fake historical date is ever invented.
 */
val MIGRATION_16_17 =
    object : Migration(16, 17) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL("ALTER TABLE month_reviews ADD COLUMN rolloverConfirmed INTEGER NOT NULL DEFAULT 0")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `goal_contributions` (" +
                    "`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                    "`goalId` INTEGER NOT NULL, " +
                    "`cycleId` INTEGER, " +
                    "`type` TEXT NOT NULL, " +
                    "`source` TEXT NOT NULL, " +
                    "`deltaPaise` INTEGER NOT NULL, " +
                    "`balanceAfterPaise` INTEGER NOT NULL, " +
                    "`occurredAtEpochMs` INTEGER, " +
                    "`recordedAtEpochMs` INTEGER NOT NULL, " +
                    "`note` TEXT, " +
                    "`idempotencyKey` TEXT, " +
                    "`sourceRef` TEXT, " +
                    "`reversedEntryId` INTEGER, " +
                    "FOREIGN KEY(`goalId`) REFERENCES `goals`(`id`) ON UPDATE NO ACTION ON DELETE RESTRICT , " +
                    "FOREIGN KEY(`cycleId`) REFERENCES `cycles`(`id`) ON UPDATE NO ACTION ON DELETE SET NULL )",
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_goal_contributions_goalId` ON `goal_contributions` (`goalId`)")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_goal_contributions_cycleId` ON `goal_contributions` (`cycleId`)")
            db.execSQL(
                "CREATE UNIQUE INDEX IF NOT EXISTS `index_goal_contributions_idempotencyKey` ON `goal_contributions` (`idempotencyKey`)",
            )
            db.execSQL(
                "CREATE INDEX IF NOT EXISTS `index_goal_contributions_reversedEntryId` ON `goal_contributions` (`reversedEntryId`)",
            )

            val nowMs = System.currentTimeMillis()
            val goals = mutableListOf<Pair<Long, Long>>()
            db.query("SELECT id, savedPaise FROM goals ORDER BY id").use { c ->
                while (c.moveToNext()) {
                    goals += c.getLong(0) to c.getLong(1)
                }
            }

            for ((goalId, savedPaise) in goals) {
                var running = 0L
                val reviews = mutableListOf<Triple<Long, Long, Long>>()
                db.query(
                    "SELECT cycleId, toSavePaise, createdAtEpochMs FROM month_reviews " +
                        "WHERE goalId = ? AND rolloverTo = 'save' AND toSavePaise > 0 " +
                        "ORDER BY createdAtEpochMs, id",
                    arrayOf(goalId),
                ).use { c ->
                    while (c.moveToNext()) {
                        reviews += Triple(c.getLong(0), c.getLong(1), c.getLong(2))
                    }
                }

                // Reconcile prior Save rollovers against existing savedPaise without inventing dates.
                val reconciledCycles = mutableListOf<Pair<Long, Triple<Long, Long, Long>>>()
                var available = savedPaise
                for (rev in reviews.asReversed()) {
                    val amt = rev.second
                    if (amt > 0L && amt <= available) {
                        available -= amt
                        reconciledCycles += 0L to rev
                    }
                }
                val openingPaise = available
                if (openingPaise > 0L) {
                    running += openingPaise
                    db.execSQL(
                        "INSERT INTO goal_contributions " +
                            "(goalId, cycleId, type, source, deltaPaise, balanceAfterPaise, occurredAtEpochMs, " +
                            "recordedAtEpochMs, note, idempotencyKey, sourceRef, reversedEntryId) " +
                            "VALUES (?, NULL, 'opening', 'migration', ?, ?, NULL, ?, ?, ?, ?, NULL)",
                        arrayOf<Any>(
                            goalId,
                            openingPaise,
                            running,
                            nowMs,
                            "Migrated saved balance",
                            "migration_opening_goal_$goalId",
                            "migration:v16",
                        ),
                    )
                }
                for ((_, rev) in reconciledCycles.asReversed()) {
                    val (cycleId, amount, createdMs) = rev
                    running += amount
                    db.execSQL(
                        "INSERT INTO goal_contributions " +
                            "(goalId, cycleId, type, source, deltaPaise, balanceAfterPaise, occurredAtEpochMs, " +
                            "recordedAtEpochMs, note, idempotencyKey, sourceRef, reversedEntryId) " +
                            "VALUES (?, ?, 'rollover', 'migration', ?, ?, ?, ?, ?, ?, ?, NULL)",
                        arrayOf<Any>(
                            goalId,
                            cycleId,
                            amount,
                            running,
                            createdMs,
                            nowMs,
                            "Month-end rollover (migrated)",
                            "rollover_cycle_$cycleId",
                            "cycle:$cycleId",
                        ),
                    )
                    db.execSQL(
                        "UPDATE month_reviews SET rolloverConfirmed = 1 WHERE cycleId = ?",
                        arrayOf<Any>(cycleId),
                    )
                }
            }
        }
    }

/**
 * Schema 17 -> 18: introduces `balance_snapshots` and `snapshot_bill_items`
 * for optional available-money accounting (ADR-0011), plus additive metadata
 * columns on `cycles`, `spends`, and `goal_contributions`.
 *
 * Existing v17 users retain 0 rows in `balance_snapshots` so every upgraded
 * plan starts cleanly in Estimated Mode without altering golden numbers or
 * existing saved balances.
 */
val MIGRATION_17_18 =
    object : Migration(17, 18) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `balance_snapshots` (" +
                    "`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                    "`cycleId` INTEGER, " +
                    "`status` TEXT NOT NULL, " +
                    "`supersedesSnapshotId` INTEGER, " +
                    "`scope` TEXT NOT NULL, " +
                    "`reportedBalancePaise` INTEGER NOT NULL, " +
                    "`asOfEpochMs` INTEGER NOT NULL, " +
                    "`asOfEpochDay` INTEGER NOT NULL, " +
                    "`incomeState` TEXT NOT NULL, " +
                    "`billsState` TEXT NOT NULL, " +
                    "`unpaidBillsIncludedPaise` INTEGER NOT NULL, " +
                    "`periodicReservesIncludedPaise` INTEGER NOT NULL, " +
                    "`savedInScopePaise` INTEGER NOT NULL, " +
                    "`cycleGoalCommitmentState` TEXT NOT NULL, " +
                    "`plannedGoalCommitmentPaise` INTEGER, " +
                    "`source` TEXT NOT NULL, " +
                    "`note` TEXT, " +
                    "`createdAtEpochMs` INTEGER NOT NULL, " +
                    "FOREIGN KEY(`cycleId`) REFERENCES `cycles`(`id`) ON UPDATE NO ACTION ON DELETE SET NULL )",
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_balance_snapshots_cycleId` ON `balance_snapshots` (`cycleId`)")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_balance_snapshots_status` ON `balance_snapshots` (`status`)")
            db.execSQL(
                "CREATE TABLE IF NOT EXISTS `snapshot_bill_items` (" +
                    "`id` INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, " +
                    "`snapshotId` INTEGER NOT NULL, " +
                    "`fixedCostId` INTEGER, " +
                    "`nameSnapshot` TEXT NOT NULL, " +
                    "`dueAmountPaise` INTEGER NOT NULL, " +
                    "`status` TEXT NOT NULL, " +
                    "`settledSpendId` INTEGER, " +
                    "`updatedAtEpochMs` INTEGER NOT NULL, " +
                    "FOREIGN KEY(`snapshotId`) REFERENCES `balance_snapshots`(`id`) ON UPDATE NO ACTION ON DELETE CASCADE , " +
                    "FOREIGN KEY(`fixedCostId`) REFERENCES `fixed_costs`(`id`) ON UPDATE NO ACTION ON DELETE SET NULL )",
            )
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_snapshot_bill_items_snapshotId` ON `snapshot_bill_items` (`snapshotId`)")
            db.execSQL("CREATE INDEX IF NOT EXISTS `index_snapshot_bill_items_fixedCostId` ON `snapshot_bill_items` (`fixedCostId`)")
            db.execSQL("ALTER TABLE cycles ADD COLUMN cycleState TEXT NOT NULL DEFAULT 'active_estimated'")
            db.execSQL("ALTER TABLE cycles ADD COLUMN waitingForRest INTEGER NOT NULL DEFAULT 0")
            db.execSQL("ALTER TABLE spends ADD COLUMN includedInSnapshotId INTEGER")
            db.execSQL("ALTER TABLE goal_contributions ADD COLUMN cashImpact TEXT NOT NULL DEFAULT 'outside_scope'")
        }
    }
