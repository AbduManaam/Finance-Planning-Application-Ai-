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
            db.execSQL("ALTER TABLE plans ADD COLUMN onlyCombined INTEGER DEFAULT NULL")
            db.execSQL(
                "UPDATE plans SET onlyCombined = 1 WHERE incomeSourceId IS NULL " +
                    "AND id = (SELECT MIN(id) FROM plans WHERE incomeSourceId IS NULL)",
            )
            db.execSQL(
                "CREATE UNIQUE INDEX IF NOT EXISTS `index_plans_onlyCombined` ON `plans` (`onlyCombined`)",
            )
        }
    }
