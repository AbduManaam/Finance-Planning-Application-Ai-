package app.payplan.core.data

import android.database.SQLException
import androidx.room.testing.MigrationTestHelper
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.core.data.db.MIGRATION_4_5
import app.payplan.core.data.db.PayPlanDatabase
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Every schema version upgrades without losing data (CLAUDE.md: Room migration
 * test per version). Runs on SQLCipher, as the app does.
 */
@RunWith(AndroidJUnit4::class)
class MigrationTest {
    private val dbName = "migration-test.db"

    init {
        System.loadLibrary("sqlcipher")
    }

    @get:Rule
    val helper =
        MigrationTestHelper(
            InstrumentationRegistry.getInstrumentation(),
            PayPlanDatabase::class.java,
            emptyList(),
            SupportOpenHelperFactory(ByteArray(32) { 7 }),
        )

    @Test
    fun v1ToV2KeepsTheProfileAndAddsLoginTables() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }

        // Validates the result against the committed schemas/…/2.json.
        val db = helper.runMigrationsAndValidate(dbName, 2, true)

        db.query("SELECT language, persona, dailyFloorPaise, appLockEnabled FROM profile").use {
            it.moveToFirst()
            assertEquals("ml", it.getString(0))
            assertEquals("buddy", it.getString(1))
            assertEquals(30_000L, it.getLong(2))
            assertEquals(1, it.getInt(3))
        }
        db.query("SELECT COUNT(*) FROM session").use {
            it.moveToFirst()
            assertEquals(0, it.getInt(0))
        }
        db.close()
    }

    @Test
    fun v2ToV3KeepsProfileAndLoginAndAddsOnboarding() {
        helper.createDatabase(dbName, 2).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'en', 'pro', 20000, 0)",
            )
            execSQL("INSERT INTO session (id, phoneE164, startedAtEpochMs) VALUES (1, '+919876543210', 1)")
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 3, true)

        db.query("SELECT language, ageBand, occupation, onboardingStep, noFixedCosts, planPerSource FROM profile").use {
            it.moveToFirst()
            assertEquals("en", it.getString(0))
            assertTrue("age band not answered yet", it.isNull(1))
            assertTrue("occupation not answered yet", it.isNull(2))
            assertEquals("an existing user starts onboarding", "about_you", it.getString(3))
            assertEquals(0, it.getInt(4))
            assertEquals(0, it.getInt(5))
        }
        db.query("SELECT COUNT(*) FROM session").use {
            it.moveToFirst()
            assertEquals("still signed in", 1, it.getInt(0))
        }
        for (table in listOf("income_sources", "fixed_costs", "goals")) {
            db.query("SELECT COUNT(*) FROM $table").use {
                it.moveToFirst()
                assertEquals(table, 0, it.getInt(0))
            }
        }
        db.close()
    }

    @Test
    fun v1ToV3RunsBothMigrations() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 3, true).close()
    }

    @Test
    fun v3ToV4KeepsOnboardingAndAddsThePlanTables() {
        helper.createDatabase(dbName, 3).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled, onboardingStep) " +
                    "VALUES (1, 'ml', 'buddy', 20000, 0, 'done')",
            )
            execSQL(
                "INSERT INTO income_sources " +
                    "(id, type, name, amountPaise, frequency, payDay, minimumPaise, paysFixedCosts) " +
                    "VALUES (1, 'salary', 'Salary', 4500000, 'monthly', 1, NULL, 1)",
            )
            execSQL(
                "INSERT INTO goals (id, preset, name, targetPaise, savedPaise, targetYearMonth, priority, status) " +
                    "VALUES (1, NULL, 'Manali', 4000000, 0, NULL, 1, 'active')",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 4, true)

        db.query("SELECT onboardingStep FROM profile").use {
            it.moveToFirst()
            assertEquals("onboarding is still finished", "done", it.getString(0))
        }
        db.query("SELECT amountPaise FROM income_sources").use {
            it.moveToFirst()
            assertEquals(4_500_000L, it.getLong(0))
        }
        db.query("SELECT name FROM goals").use {
            it.moveToFirst()
            assertEquals("Manali", it.getString(0))
        }
        for (table in listOf("plans", "plan_versions")) {
            db.query("SELECT COUNT(*) FROM $table").use {
                it.moveToFirst()
                assertEquals("$table starts empty: no plan chosen yet", 0, it.getInt(0))
            }
        }
        db.close()
    }

    @Test
    fun v4ToV5AddsTheModeAndKeepsTheCombinedPlanSingle() {
        helper.createDatabase(dbName, 4).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled, onboardingStep) " +
                    "VALUES (1, 'ml', 'buddy', 20000, 0, 'done')",
            )
            execSQL("INSERT INTO plans (id, incomeSourceId) VALUES (1, NULL)")
            execSQL(
                "INSERT INTO plan_versions " +
                    "(id, planId, rule, splitJson, effectiveFromEpochDay, createdReason, " +
                    "createdAtEpochMs, createdOnEpochDay) " +
                    "VALUES (1, 1, 'r75', '{\"id\":\"r75\"}', 20793, 'onboarding', 1796000000000, 20793)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 5, true, MIGRATION_4_5)

        // Q-O: the plan that was already there becomes the combined plan.
        db.query("SELECT mode FROM plans WHERE id = 1").use {
            it.moveToFirst()
            assertEquals("combined", it.getString(0))
        }
        db.query("SELECT rule FROM plan_versions").use {
            it.moveToFirst()
            assertEquals("the plan's history survives the migration", "r75", it.getString(0))
        }
        // v4's unique index let NULLs repeat; uniq_one_combined_plan does not.
        assertThrows(SQLException::class.java) {
            db.execSQL("INSERT INTO plans (id, incomeSourceId, mode) VALUES (2, NULL, 'combined')")
        }
        db.close()
    }

    @Test
    fun v1ToV5RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 5, true, MIGRATION_4_5).close()
    }

    @Test
    fun v1ToV4RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 4, true).close()
    }
}
