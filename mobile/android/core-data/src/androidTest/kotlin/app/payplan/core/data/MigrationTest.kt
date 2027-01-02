package app.payplan.core.data

import android.database.SQLException
import androidx.room.testing.MigrationTestHelper
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.core.data.db.MIGRATION_16_17
import app.payplan.core.data.db.MIGRATION_17_18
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

        db
            .query(
                "SELECT language, ageBand, occupation, onboardingStep, noFixedCosts, planPerSource " +
                    "FROM profile",
            ).use {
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

    /**
     * A v4 database with real data in every table, migrated to v5. The data
     * and the checks are in [seedV4Data] and its companions.
     */
    @Test
    fun v4ToV5KeepsEveryRecordAndDefaultsTheModeToCombined() {
        helper.createDatabase(dbName, 4).apply {
            seedV4Data()
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 5, true, MIGRATION_4_5)

        db.assertPlanSurvived()
        db.assertMoneySurvived()
        db.assertSettingsSurvived()
        db.close()
    }

    @Test
    fun afterV5OnlyOneCombinedPlanCanExist() {
        helper.createDatabase(dbName, 4).apply {
            execSQL("INSERT INTO plans (id, incomeSourceId) VALUES (1, NULL)")
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 5, true, MIGRATION_4_5)

        // v4's unique index let NULLs repeat, so two plans for all income were
        // possible. onlyCombined is 1 on the combined plan and its unique
        // index allows no second — the row the app would write is refused.
        assertThrows(SQLException::class.java) {
            db.execSQL(
                "INSERT INTO plans (id, incomeSourceId, mode, onlyCombined) " +
                    "VALUES (2, NULL, 'combined', 1)",
            )
        }
        db.query("SELECT COUNT(*) FROM plans").use {
            it.moveToFirst()
            assertEquals("the refused insert changed nothing", 1, it.getInt(0))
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
    fun v5ToV6KeepsEveryRecordAndAddsAnEmptySpendsTable() {
        helper.createDatabase(dbName, 4).apply {
            seedV4Data()
            close()
        }
        helper.runMigrationsAndValidate(dbName, 5, true, MIGRATION_4_5).close()

        val db = helper.runMigrationsAndValidate(dbName, 6, true, MIGRATION_4_5)

        db.assertPlanSurvived()
        db.assertMoneySurvived()
        db.assertSettingsSurvived()
        db.query("SELECT COUNT(*) FROM spends").use { c ->
            c.moveToFirst()
            assertEquals(0, c.getInt(0))
        }
        db.close()
    }

    @Test
    fun v6ToV7KeepsSpendsAndAddsAnEmptyCyclesTable() {
        helper.createDatabase(dbName, 6).apply {
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, " +
                    "spentOnEpochDay, source, createdAtEpochMs) " +
                    "VALUES (1, 20050, 'Spend', 'spend', 'food', 'Lunch', 20432, 'manual', 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 7, true, MIGRATION_4_5)

        db.query("SELECT amountPaise, note FROM spends WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(20050L, c.getLong(0))
            assertEquals("Lunch", c.getString(1))
        }
        db.query("SELECT COUNT(*) FROM cycles").use { c ->
            c.moveToFirst()
            assertEquals(0, c.getInt(0))
        }
        db.close()
    }

    @Test
    fun v7ToV8KeepsCyclesAndAddsAnEmptyReviewsTable() {
        helper.createDatabase(dbName, 7).apply {
            execSQL(
                "INSERT INTO cycles (id, scheduledEpochDay, startEpochDay, endEpochDay, partial, createdAtEpochMs) " +
                    "VALUES (1, 20423, 20423, 20452, 0, 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 8, true, MIGRATION_4_5)

        db.query("SELECT endEpochDay FROM cycles WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(20452L, c.getLong(0))
        }
        db.query("SELECT COUNT(*) FROM month_reviews").use { c ->
            c.moveToFirst()
            assertEquals(0, c.getInt(0))
        }
        db.close()
    }

    @Test
    fun v1ToV8RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 8, true, MIGRATION_4_5).close()
    }

    @Test
    fun v8ToV9KeepsSpendsAndAddsEmptySmsTablesWithTrackingOff() {
        helper.createDatabase(dbName, 8).apply {
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, spentOnEpochDay, source, createdAtEpochMs) " +
                    "VALUES (1, 45000, 'Spend', 'spend', NULL, NULL, 20432, 'manual', 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 9, true, MIGRATION_4_5)

        db.query("SELECT amountPaise FROM spends WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(45000L, c.getLong(0))
        }
        for (table in listOf("sms_transactions", "sms_rules", "sms_accounts", "sms_settings")) {
            db.query("SELECT COUNT(*) FROM $table").use { c ->
                c.moveToFirst()
                assertEquals(table, 0, c.getInt(0))
            }
        }
        db.close()
    }

    @Test
    fun v9ToV10KeepsTheProfileAndUsesThePhonesFont() {
        helper.createDatabase(dbName, 9).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 10, true, MIGRATION_4_5)

        db.query("SELECT language, persona, font FROM profile WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals("ml", c.getString(0))
            assertEquals("buddy", c.getString(1))
            assertEquals("system", c.getString(2))
        }
        db.close()
    }

    @Test
    fun v1ToV10RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 10, true, MIGRATION_4_5).close()
    }

    @Test
    fun v10ToV11KeepsSpendsAndSmsAndAddsAnEmptyScanPaymentsTable() {
        helper.createDatabase(dbName, 10).apply {
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, spentOnEpochDay, source, createdAtEpochMs) " +
                    "VALUES (1, 54000, 'Spend', 'spend', NULL, NULL, 20432, 'sms', 0)",
            )
            execSQL(
                "INSERT INTO sms_transactions (id, smsHash, direction, kind, amountPaise, counterparty, accountLast4, " +
                    "sentAtEpochMs, status, spendId, createdAtEpochMs) " +
                    "VALUES (1, 'h', 'debit', 'normal', 54000, 'FRESHMART', '1234', 0, 'tracked', 1, 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 11, true, MIGRATION_4_5)

        db.query("SELECT amountPaise, source FROM spends WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(54000L, c.getLong(0))
            assertEquals("sms", c.getString(1))
        }
        db.query("SELECT status, spendId FROM sms_transactions WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals("tracked", c.getString(0))
            assertEquals(1L, c.getLong(1))
        }
        db.query("SELECT COUNT(*) FROM scan_payments").use { c ->
            c.moveToFirst()
            assertEquals(0, c.getInt(0))
        }
        db.close()
    }

    @Test
    fun v1ToV11RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 11, true, MIGRATION_4_5).close()
    }

    @Test
    fun v11ToV12KeepsExistingSpendsAndDefaultsPaymentMethodToNull() {
        helper.createDatabase(dbName, 11).apply {
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, spentOnEpochDay, source, createdAtEpochMs) " +
                    "VALUES (1, 20000, 'Spend', 'spend', 'food', 'tea', 20432, 'manual', 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 12, true, MIGRATION_4_5)

        db.query("SELECT amountPaise, note, paymentMethod FROM spends WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(20000L, c.getLong(0))
            assertEquals("tea", c.getString(1))
            assertTrue(c.isNull(2))
        }
        db.close()
    }

    @Test
    fun v1ToV12RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 12, true, MIGRATION_4_5).close()
    }

    @Test
    fun v12ToV13KeepsSmsAndDefaultsInstrumentToBank() {
        helper.createDatabase(dbName, 12).apply {
            execSQL(
                "INSERT INTO sms_transactions (id, smsHash, direction, kind, amountPaise, counterparty, accountLast4, " +
                    "sentAtEpochMs, status, createdAtEpochMs) " +
                    "VALUES (1, 'h12', 'debit', 'normal', 20000, 'ZUDIO', '1234', 0, 'pending', 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 13, true, MIGRATION_4_5)

        db.query("SELECT amountPaise, instrument FROM sms_transactions WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(20000L, c.getLong(0))
            assertEquals("bank", c.getString(1))
        }
        db.close()
    }

    @Test
    fun v1ToV13RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 13, true, MIGRATION_4_5).close()
    }

    @Test
    fun v13ToV14KeepsFixedCostsAndDefaultsNextDueYearMonthToNull() {
        helper.createDatabase(dbName, 13).apply {
            execSQL(
                "INSERT INTO fixed_costs (id, preset, name, amountPaise, dueDay, repeatMonths) " +
                    "VALUES (1, 'insurance', 'Insurance', 1200000, 15, 12)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 14, true, MIGRATION_4_5)

        db.query("SELECT name, repeatMonths, nextDueYearMonth FROM fixed_costs WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals("Insurance", c.getString(0))
            assertEquals(12, c.getInt(1))
            assertTrue(c.isNull(2))
        }
        db.close()
    }

    @Test
    fun v1ToV14RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 14, true, MIGRATION_4_5).close()
    }

    @Test
    fun v14ToV15KeepsCyclesAndDefaultsSalaryAdjustmentColumns() {
        helper.createDatabase(dbName, 14).apply {
            execSQL(
                "INSERT INTO cycles (id, scheduledEpochDay, startEpochDay, endEpochDay, partial, createdAtEpochMs) " +
                    "VALUES (1, 20423, 20423, 20453, 0, 0)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 15, true, MIGRATION_4_5)

        db.query(
            "SELECT scheduledEpochDay, actualIncomePaise, bonusChoice, coverShortfallFromSavings FROM cycles WHERE id = 1",
        ).use { c ->
            c.moveToFirst()
            assertEquals(20423L, c.getLong(0))
            assertTrue(c.isNull(1))
            assertTrue(c.isNull(2))
            assertEquals(0, c.getInt(3))
        }
        db.close()
    }

    @Test
    fun v1ToV15RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 15, true, MIGRATION_4_5).close()
    }

    @Test
    fun v15ToV16KeepsScanPaymentsAndAddsReceipts() {
        helper.createDatabase(dbName, 15).apply {
            execSQL(
                "INSERT INTO scan_payments (id, amountPaise, bucketName, bucketKind, status, handedOffAtEpochMs) " +
                    "VALUES (1, 54000, 'Spend', 'spend', 'pending', 1000)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 16, true, MIGRATION_4_5)

        db.query("SELECT amountPaise, status FROM scan_payments WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(54_000L, c.getLong(0))
            assertEquals("pending", c.getString(1))
        }
        db.query("SELECT COUNT(*) FROM receipts").use { c ->
            c.moveToFirst()
            assertEquals(0, c.getInt(0))
        }
        db.close()
    }

    @Test
    fun v1ToV16RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 16, true, MIGRATION_4_5).close()
    }

    @Test
    fun v16ToV17PreservesSavedAmountsReconcilesRolloversAndLeavesMigratedDatesNull() {
        helper.createDatabase(dbName, 16).apply {
            execSQL(
                "INSERT INTO goals (id, preset, name, targetPaise, savedPaise, priority, status) " +
                    "VALUES (1, 'emergency_fund', 'Emergency', 5400000, 250000, 1, 'active')",
            )
            execSQL(
                "INSERT INTO goals (id, preset, name, targetPaise, savedPaise, priority, status) " +
                    "VALUES (2, 'trip', 'Manali', 4000000, 131000, 2, 'active')",
            )
            execSQL(
                "INSERT INTO cycles (id, scheduledEpochDay, startEpochDay, endEpochDay, partial, createdAtEpochMs) " +
                    "VALUES (1, 20000, 20000, 20029, 0, 1700000000000)",
            )
            execSQL(
                "INSERT INTO month_reviews (id, cycleId, unspentPaise, rolloverTo, toSavePaise, toNextSpendPaise, goalId, createdAtEpochMs) " +
                    "VALUES (1, 1, 31000, 'save', 31000, 0, 2, 1700000005000)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 17, true, MIGRATION_4_5, MIGRATION_16_17)

        db.query("SELECT savedPaise FROM goals WHERE id = 1").use { c ->
            c.moveToFirst()
            assertEquals(250_000L, c.getLong(0))
        }
        db.query("SELECT type, source, deltaPaise, occurredAtEpochMs FROM goal_contributions WHERE goalId = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("opening", c.getString(0))
            assertEquals("migration", c.getString(1))
            assertEquals(250_000L, c.getLong(2))
            assertTrue("migrated opening entry must not invent a historical date", c.isNull(3))
        }
        db.query("SELECT SUM(deltaPaise) FROM goal_contributions WHERE goalId = 2").use { c ->
            c.moveToFirst()
            assertEquals(131_000L, c.getLong(0))
        }
        db.query("SELECT rolloverConfirmed FROM month_reviews WHERE cycleId = 1").use { c ->
            c.moveToFirst()
            assertEquals(1, c.getInt(0))
        }
        db.close()
    }

    @Test
    fun v17ToV18PreservesAllDataWithoutAddingSnapshots() {
        helper.createDatabase(dbName, 17).apply {
            execSQL(
                "INSERT INTO goals (id, preset, name, targetPaise, savedPaise, targetYearMonth, priority, status) " +
                    "VALUES (1, 'emergency', 'Emergency fund', 5400000, 250000, NULL, 1, 'active')",
            )
            execSQL(
                "INSERT INTO cycles (id, scheduledEpochDay, startEpochDay, endEpochDay, partial, createdAtEpochMs) " +
                    "VALUES (1, 20000, 20000, 20029, 0, 1700000000000)",
            )
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, spentOnEpochDay, source, createdAtEpochMs) " +
                    "VALUES (1, 20000, 'Spend', 'spend', 'food', 'Tea', 20005, 'manual', 1700000100000)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 18, true, MIGRATION_4_5, MIGRATION_16_17, MIGRATION_17_18)
        db.query("SELECT COUNT(*) FROM balance_snapshots").use { c ->
            c.moveToFirst()
            assertEquals(0, c.getInt(0))
        }
        db.query("SELECT cycleState, waitingForRest FROM cycles WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("active_estimated", c.getString(0))
            assertEquals(0, c.getInt(1))
        }
        db.query("SELECT includedInSnapshotId FROM spends WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertTrue(c.isNull(0))
        }
        db.close()
    }

    @Test
    fun v18ToV20PreservesReceipt() {
        helper.createDatabase(dbName, 18).apply {
            execSQL("INSERT INTO receipts(title, filePath, fileSizeBytes, capturedOnEpochDay, createdAtEpochMs) VALUES ('Test', 'local.jpg', 12, 7, 9)")
            close()
        }
        val db = helper.runMigrationsAndValidate(dbName, 20, true)
        db.query("SELECT title, detailsJson FROM receipts").use {
            check(it.moveToFirst() && it.getString(0) == "Test" && it.isNull(1))
        }
        db.close()
    }

    @Test
    fun v19ToV20PreservesProfileName() {
        helper.createDatabase(dbName, 19).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled, displayName) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1, 'Sample')",
            )
            close()
        }
        val db = helper.runMigrationsAndValidate(dbName, 20, true)
        db.query("SELECT displayName FROM profile").use {
            assertTrue(it.moveToFirst())
            assertEquals("Sample", it.getString(0))
        }
        db.close()
    }

    @Test
    fun v1ToV20RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 20, true, MIGRATION_4_5, MIGRATION_16_17, MIGRATION_17_18).close()
    }

    @Test
    fun v18ToV19KeepsAllFinancialDataAndDefaultsDisplayNameToNull() {
        helper.createDatabase(dbName, 18).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled, ageBand, " +
                    "occupation, onboardingStep, noFixedCosts, planPerSource, font) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1, '25_34', 'salaried', 'done', 0, 1, 'inter')",
            )
            execSQL(
                "INSERT INTO income_sources (id, type, name, amountPaise, frequency, payDay, minimumPaise, paysFixedCosts) " +
                    "VALUES (1, 'salary', 'Salary', 4500000, 'monthly', 7, NULL, 1)",
            )
            execSQL(
                "INSERT INTO fixed_costs (id, preset, name, amountPaise, dueDay, repeatMonths, paidFromIncomeId, endsOnEpochDay, nextDueYearMonth) " +
                    "VALUES (1, 'rent', 'Rent', 1200000, 1, 1, 1, NULL, NULL)",
            )
            execSQL(
                "INSERT INTO cycles (id, scheduledEpochDay, startEpochDay, endEpochDay, partial, createdAtEpochMs, " +
                    "actualIncomePaise, bonusChoice, coverShortfallFromSavings, cycleState, waitingForRest) " +
                    "VALUES (1, 20000, 20000, 20029, 0, 1700000000000, 4500000, NULL, 0, 'active_funded', 0)",
            )
            execSQL("INSERT INTO plans (id, incomeSourceId, mode, onlyCombined) VALUES (1, NULL, 'combined', 1)")
            execSQL(
                "INSERT INTO plan_versions (id, planId, rule, splitJson, effectiveFromEpochDay, createdReason, createdAtEpochMs, createdOnEpochDay) " +
                    "VALUES (1, 1, 'r75', '{\"id\":\"r75\"}', 20000, 'onboarding', 1700000000000, 20000)",
            )
            execSQL(
                "INSERT INTO goals (id, preset, name, targetPaise, savedPaise, targetYearMonth, priority, status) " +
                    "VALUES (1, 'emergency', 'Emergency fund', 5400000, 250000, 202709, 1, 'active')",
            )
            execSQL(
                "INSERT INTO goal_contributions (id, goalId, cycleId, type, source, deltaPaise, balanceAfterPaise, " +
                    "occurredAtEpochMs, recordedAtEpochMs, note, idempotencyKey, sourceRef, reversedEntryId, cashImpact) " +
                    "VALUES (1, 1, 1, 'contribution', 'manual', 250000, 250000, 1700000050000, 1700000050000, " +
                    "'Initial', 'k1', NULL, NULL, 'outside_scope')",
            )
            execSQL(
                "INSERT INTO balance_snapshots (id, cycleId, status, supersedesSnapshotId, scope, reportedBalancePaise, " +
                    "asOfEpochMs, asOfEpochDay, incomeState, billsState, unpaidBillsIncludedPaise, periodicReservesIncludedPaise, " +
                    "savedInScopePaise, cycleGoalCommitmentState, plannedGoalCommitmentPaise, source, note, createdAtEpochMs) " +
                    "VALUES (1, 1, 'active', NULL, 'bank_plus_cash', 1800000, 1700000060000, 20001, 'received', 'entered', " +
                    "1200000, 0, 0, 'full', 675000, 'home', 'Snapshot', 1700000060000)",
            )
            execSQL(
                "INSERT INTO snapshot_bill_items (id, snapshotId, fixedCostId, nameSnapshot, dueAmountPaise, status, settledSpendId, updatedAtEpochMs) " +
                    "VALUES (1, 1, 1, 'Rent', 1200000, 'unpaid', NULL, 1700000060000)",
            )
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, spentOnEpochDay, source, " +
                    "createdAtEpochMs, paymentMethod, includedInSnapshotId) " +
                    "VALUES (1, 20000, 'Spend', 'spend', 'food', 'Tea', 20005, 'manual', 1700000100000, 'upi', 1)",
            )
            execSQL(
                "INSERT INTO month_reviews (id, cycleId, unspentPaise, rolloverTo, toSavePaise, toNextSpendPaise, goalId, createdAtEpochMs, rolloverConfirmed) " +
                    "VALUES (1, 1, 31000, 'save', 31000, 0, 1, 1700000200000, 1)",
            )
            execSQL(
                "INSERT INTO sms_transactions (id, smsHash, direction, kind, amountPaise, counterparty, accountLast4, " +
                    "sentAtEpochMs, status, spendId, matchedId, incomeSourceId, createdAtEpochMs, decidedAtEpochMs, instrument) " +
                    "VALUES (1, 'h18', 'debit', 'normal', 20000, 'CHAI', '1234', 1700000100000, 'tracked', 1, NULL, NULL, 1700000100000, 1700000100000, 'bank')",
            )
            execSQL(
                "INSERT INTO scan_payments (id, payeeName, amountPaise, bucketName, bucketKind, category, status, spendId, smsId, handedOffAtEpochMs, decidedAtEpochMs) " +
                    "VALUES (1, 'Fresh Mart', 54000, 'Spend', 'spend', 'food', 'pending', 1, NULL, 1700000150000, 1700000155000)",
            )
            execSQL(
                "INSERT INTO receipts (id, spendId, title, merchant, amountPaise, category, warrantyUntilEpochDay, note, " +
                    "filePath, fileSizeBytes, capturedOnEpochDay, createdAtEpochMs) " +
                    "VALUES (1, 1, 'Tea bill', 'Chai Point', 20000, 'food', NULL, NULL, '/files/receipts/r1.jpg', 12000, 20005, 1700000160000)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 19, true, MIGRATION_4_5, MIGRATION_16_17, MIGRATION_17_18)

        db.query(
            "SELECT language, persona, dailyFloorPaise, appLockEnabled, onboardingStep, planPerSource, font, displayName " +
                "FROM profile WHERE id = 1",
        ).use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("ml", c.getString(0))
            assertEquals("buddy", c.getString(1))
            assertEquals(30_000L, c.getLong(2))
            assertEquals(1, c.getInt(3))
            assertEquals("done", c.getString(4))
            assertEquals(1, c.getInt(5))
            assertEquals("inter", c.getString(6))
            assertTrue(c.isNull(7))
        }
        db.query("SELECT amountPaise, payDay FROM income_sources WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(4_500_000L, c.getLong(0))
            assertEquals(7, c.getInt(1))
        }
        db.query("SELECT amountPaise, dueDay FROM fixed_costs WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(1_200_000L, c.getLong(0))
            assertEquals(1, c.getInt(1))
        }
        db.query("SELECT actualIncomePaise, cycleState FROM cycles WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(4_500_000L, c.getLong(0))
            assertEquals("active_funded", c.getString(1))
        }
        db.query("SELECT rule, splitJson FROM plan_versions WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("r75", c.getString(0))
            assertEquals("{\"id\":\"r75\"}", c.getString(1))
        }
        db.query("SELECT savedPaise, targetYearMonth FROM goals WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(250_000L, c.getLong(0))
            assertEquals(202709, c.getInt(1))
        }
        db.query("SELECT deltaPaise, balanceAfterPaise, cashImpact FROM goal_contributions WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(250_000L, c.getLong(0))
            assertEquals(250_000L, c.getLong(1))
            assertEquals("outside_scope", c.getString(2))
        }
        db.query("SELECT reportedBalancePaise, unpaidBillsIncludedPaise, plannedGoalCommitmentPaise FROM balance_snapshots WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(1_800_000L, c.getLong(0))
            assertEquals(1_200_000L, c.getLong(1))
            assertEquals(675_000L, c.getLong(2))
        }
        db.query("SELECT dueAmountPaise, status FROM snapshot_bill_items WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(1_200_000L, c.getLong(0))
            assertEquals("unpaid", c.getString(1))
        }
        db.query("SELECT amountPaise, paymentMethod, includedInSnapshotId FROM spends WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(20_000L, c.getLong(0))
            assertEquals("upi", c.getString(1))
            assertEquals(1L, c.getLong(2))
        }
        db.query("SELECT toSavePaise, rolloverConfirmed FROM month_reviews WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(31_000L, c.getLong(0))
            assertEquals(1, c.getInt(1))
        }
        db.query("SELECT amountPaise, status, instrument FROM sms_transactions WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(20_000L, c.getLong(0))
            assertEquals("tracked", c.getString(1))
            assertEquals("bank", c.getString(2))
        }
        db.query("SELECT amountPaise, status FROM scan_payments WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(54_000L, c.getLong(0))
            assertEquals("pending", c.getString(1))
        }
        db.query("SELECT title, amountPaise, filePath FROM receipts WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("Tea bill", c.getString(0))
            assertEquals(20_000L, c.getLong(1))
            assertEquals("/files/receipts/r1.jpg", c.getString(2))
        }

        // Verify the new v19 displayName column accepts updates, Unicode/Malayalam values, and NULL clearing cleanly.
        db.execSQL("UPDATE profile SET displayName = 'Arjun' WHERE id = 1")
        db.query("SELECT displayName FROM profile WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("Arjun", c.getString(0))
        }
        db.execSQL("UPDATE profile SET displayName = 'അർജുൻ കെ പി' WHERE id = 1")
        db.query("SELECT displayName FROM profile WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("അർജുൻ കെ പി", c.getString(0))
        }
        db.execSQL("UPDATE profile SET displayName = NULL WHERE id = 1")
        db.query("SELECT displayName, language, font FROM profile WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertTrue(c.isNull(0))
            assertEquals("ml", c.getString(1))
            assertEquals("inter", c.getString(2))
        }
        db.close()
    }

    @Test
    fun v1ToV19RunsEveryMigration() {
        helper.createDatabase(dbName, 1).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled) " +
                    "VALUES (1, 'ml', 'buddy', 30000, 1)",
            )
            close()
        }
        helper.runMigrationsAndValidate(dbName, 19, true, MIGRATION_4_5, MIGRATION_16_17, MIGRATION_17_18).close()
    }

    @Test
    fun v16ToV19PreservesRealSchemaDataReconcilesRolloversAndDefaultsDisplayNameToNull() {
        helper.createDatabase(dbName, 16).apply {
            execSQL(
                "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled, ageBand, " +
                    "occupation, onboardingStep, noFixedCosts, planPerSource, font) " +
                    "VALUES (1, 'en', 'pro', 20000, 1, '25_34', 'salaried', 'done', 0, 0, 'jakarta')",
            )
            execSQL(
                "INSERT INTO income_sources (id, type, name, amountPaise, frequency, payDay, minimumPaise, paysFixedCosts) " +
                    "VALUES (1, 'salary', 'Salary', 4500000, 'monthly', 1, NULL, 1)",
            )
            execSQL(
                "INSERT INTO fixed_costs (id, preset, name, amountPaise, dueDay, repeatMonths, paidFromIncomeId, endsOnEpochDay, nextDueYearMonth) " +
                    "VALUES (1, 'rent', 'Rent', 1200000, 5, 1, 1, NULL, NULL)",
            )
            execSQL(
                "INSERT INTO goals (id, preset, name, targetPaise, savedPaise, targetYearMonth, priority, status) " +
                    "VALUES (1, 'emergency_fund', 'Emergency', 5400000, 281000, NULL, 1, 'active')",
            )
            execSQL("INSERT INTO plans (id, incomeSourceId, mode, onlyCombined) VALUES (1, NULL, 'combined', 1)")
            execSQL(
                "INSERT INTO plan_versions (id, planId, rule, splitJson, effectiveFromEpochDay, createdReason, createdAtEpochMs, createdOnEpochDay) " +
                    "VALUES (1, 1, 'r75', '{\"id\":\"r75\"}', 20000, 'onboarding', 1700000000000, 20000)",
            )
            execSQL(
                "INSERT INTO cycles (id, scheduledEpochDay, startEpochDay, endEpochDay, partial, createdAtEpochMs, actualIncomePaise, bonusChoice, coverShortfallFromSavings) " +
                    "VALUES (1, 20000, 20000, 20029, 0, 1700000000000, 4500000, NULL, 0)",
            )
            execSQL(
                "INSERT INTO spends (id, amountPaise, bucketName, bucketKind, category, note, spentOnEpochDay, source, createdAtEpochMs, paymentMethod) " +
                    "VALUES (1, 25000, 'Spend', 'spend', 'food', 'Lunch', 20005, 'manual', 1700000100000, 'upi')",
            )
            execSQL(
                "INSERT INTO month_reviews (id, cycleId, unspentPaise, rolloverTo, toSavePaise, toNextSpendPaise, goalId, createdAtEpochMs) " +
                    "VALUES (1, 1, 31000, 'save', 31000, 0, 1, 1700000200000)",
            )
            execSQL(
                "INSERT INTO receipts (id, spendId, title, merchant, amountPaise, category, warrantyUntilEpochDay, note, filePath, fileSizeBytes, capturedOnEpochDay, createdAtEpochMs) " +
                    "VALUES (1, 1, 'Lunch bill', 'Cafe', 25000, 'food', NULL, NULL, '/files/receipts/r16.jpg', 14000, 20005, 1700000110000)",
            )
            close()
        }

        val db = helper.runMigrationsAndValidate(dbName, 19, true, MIGRATION_4_5, MIGRATION_16_17, MIGRATION_17_18)

        db.query("SELECT font, displayName FROM profile WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("jakarta", c.getString(0))
            assertTrue(c.isNull(1))
        }
        db.query("SELECT savedPaise FROM goals WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(281_000L, c.getLong(0))
        }
        db.query("SELECT SUM(deltaPaise) FROM goal_contributions WHERE goalId = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(281_000L, c.getLong(0))
        }
        db.query("SELECT COUNT(*) FROM balance_snapshots").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(0, c.getInt(0))
        }
        db.query("SELECT cycleState FROM cycles WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("active_estimated", c.getString(0))
        }
        db.query("SELECT amountPaise, includedInSnapshotId FROM spends WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals(25_000L, c.getLong(0))
            assertTrue(c.isNull(1))
        }
        db.query("SELECT title, filePath FROM receipts WHERE id = 1").use { c ->
            assertTrue(c.moveToFirst())
            assertEquals("Lunch bill", c.getString(0))
            assertEquals("/files/receipts/r16.jpg", c.getString(1))
        }
        db.close()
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
