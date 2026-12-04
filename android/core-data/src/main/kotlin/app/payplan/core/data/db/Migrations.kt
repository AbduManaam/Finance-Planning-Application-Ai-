package app.payplan.core.data.db

import androidx.room.migration.Migration
import androidx.sqlite.db.SupportSQLiteDatabase

/**
 * Schema 4 → 5: `plans.mode` (Q-O) and the index that keeps the combined plan
 * single.
 *
 * Written by hand rather than generated, because only half of it can be
 * generated: adding a column with a literal default is an auto-migration, but
 * the index needs a `WHERE` clause and Room's `@Index` has no way to say one.
 *
 * SQLite counts NULLs as distinct, so the unique index on `incomeSourceId`
 * that v4 created does **not** stop a second plan with `incomeSourceId IS
 * NULL`. `uniq_one_combined_plan` closes that: at most one row may exist with
 * no income source. Its name deliberately avoids Room's `index_` prefix, so
 * Room neither manages nor validates it and the schema stays in step.
 */
val MIGRATION_4_5 =
    object : Migration(4, 5) {
        override fun migrate(db: SupportSQLiteDatabase) {
            db.execSQL("ALTER TABLE plans ADD COLUMN mode TEXT NOT NULL DEFAULT 'combined'")
            db.execSQL(
                "CREATE UNIQUE INDEX IF NOT EXISTS uniq_one_combined_plan " +
                    "ON plans(mode) WHERE incomeSourceId IS NULL",
            )
        }
    }
