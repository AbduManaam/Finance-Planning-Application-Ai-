package app.payplan.core.data

import androidx.sqlite.db.SupportSQLiteDatabase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue

/**
 * A v4 database with real data in every table, and the checks that each record
 * is still there, unchanged, after a migration. Money is the point of this
 * app, so every amount, date and flag is read back and compared, not merely
 * counted. Used by [MigrationTest].
 */
internal fun SupportSQLiteDatabase.seedV4Data() {
    execSQL(
        "INSERT INTO profile (id, language, persona, dailyFloorPaise, appLockEnabled, ageBand, " +
            "occupation, onboardingStep, noFixedCosts, planPerSource) " +
            "VALUES (1, 'ml', 'buddy', 20000, 1, '25_34', 'salaried', 'done', 0, 1)",
    )
    execSQL("INSERT INTO session (id, phoneE164, startedAtEpochMs) VALUES (1, 'hmac-abc', 1795000000000)")
    execSQL(
        "INSERT INTO login_attempts (phoneE164, failures, lockedUntilEpochMs) " +
            "VALUES ('hmac-abc', 2, 1795000600000)",
    )
    // Arjun: salary ₹45,000 on the 7th, freelance with a ₹5,000 minimum.
    execSQL(
        "INSERT INTO income_sources " +
            "(id, type, name, amountPaise, frequency, payDay, minimumPaise, paysFixedCosts) VALUES " +
            "(1, 'salary', 'Salary', 4500000, 'monthly', 7, NULL, 1), " +
            "(2, 'freelance', 'Freelance', 0, 'irregular', NULL, 500000, 0)",
    )
    // Rent ₹12,000 on the 1st and an EMI ₹4,000 on the 5th, both paid from the salary.
    execSQL(
        "INSERT INTO fixed_costs " +
            "(id, preset, name, amountPaise, dueDay, repeatMonths, paidFromIncomeId, endsOnEpochDay) VALUES " +
            "(1, 'rent', 'Rent', 1200000, 1, 1, 1, NULL), " +
            "(2, NULL, 'Bike EMI', 400000, 5, 1, 1, 21184)",
    )
    // Manali ₹40,000 with ₹3,500 already saved, and the emergency fund.
    execSQL(
        "INSERT INTO goals " +
            "(id, preset, name, targetPaise, savedPaise, targetYearMonth, priority, status) VALUES " +
            "(1, NULL, 'Manali', 4000000, 350000, '2027-09', 1, 'active'), " +
            "(2, 'emergency', 'Emergency fund', 5400000, 0, NULL, 2, 'active')",
    )
    execSQL("INSERT INTO plans (id, incomeSourceId) VALUES (1, NULL)")
    execSQL(
        "INSERT INTO plan_versions " +
            "(id, planId, rule, splitJson, effectiveFromEpochDay, createdReason, " +
            "createdAtEpochMs, createdOnEpochDay) VALUES " +
            "(1, 1, 'r75', '{\"id\":\"r75\"}', 20789, 'onboarding', 1795000000000, 20789), " +
            "(2, 1, 'r50', '{\"id\":\"r50\"}', 20793, 'mid_month', 1795300000000, 20793)",
    )
}

/** Q-O: the plan that existed becomes the combined plan, and nothing else moves. */
internal fun SupportSQLiteDatabase.assertPlanSurvived() {
    query("SELECT id, incomeSourceId, mode, onlyCombined FROM plans").use {
        assertEquals("one plan, as before", 1, it.count)
        it.moveToFirst()
        assertEquals(1L, it.getLong(0))
        assertTrue("still the plan for all income", it.isNull(1))
        assertEquals("combined", it.getString(2))
        assertEquals("flagged as the one combined plan", 1L, it.getLong(3))
    }
    // The plan's whole history, in order, byte for byte.
    query(
        "SELECT rule, splitJson, effectiveFromEpochDay, createdReason, createdAtEpochMs " +
            "FROM plan_versions ORDER BY id",
    ).use {
        assertEquals(2, it.count)
        it.moveToFirst()
        assertEquals("r75", it.getString(0))
        assertEquals("""{"id":"r75"}""", it.getString(1))
        assertEquals(20_789L, it.getLong(2))
        assertEquals("onboarding", it.getString(3))
        assertEquals(1_795_000_000_000L, it.getLong(4))
        it.moveToNext()
        assertEquals("r50", it.getString(0))
        assertEquals("mid_month", it.getString(3))
        assertEquals(1_795_300_000_000L, it.getLong(4))
    }
}

/** Income, fixed costs and goals: every paise, day and flag as it was. */
internal fun SupportSQLiteDatabase.assertMoneySurvived() {
    // Income: both sources, their amounts, the irregular minimum and the payer flag.
    query(
        "SELECT id, type, name, amountPaise, frequency, payDay, minimumPaise, paysFixedCosts " +
            "FROM income_sources ORDER BY id",
    ).use {
        assertEquals(2, it.count)
        it.moveToFirst()
        assertEquals("salary", it.getString(1))
        assertEquals(4_500_000L, it.getLong(3))
        assertEquals(7, it.getInt(5))
        assertTrue("a salary has no minimum", it.isNull(6))
        assertEquals(1, it.getInt(7))
        it.moveToNext()
        assertEquals("Freelance", it.getString(2))
        assertEquals("irregular", it.getString(4))
        assertTrue("irregular income has no pay day", it.isNull(5))
        assertEquals(500_000L, it.getLong(6))
    }
    // Fixed costs: amounts, due days, the paying income and the end date.
    query(
        "SELECT id, preset, name, amountPaise, dueDay, repeatMonths, paidFromIncomeId, endsOnEpochDay " +
            "FROM fixed_costs ORDER BY id",
    ).use {
        assertEquals(2, it.count)
        it.moveToFirst()
        assertEquals("rent", it.getString(1))
        assertEquals(1_200_000L, it.getLong(3))
        assertEquals(1, it.getInt(4))
        assertEquals(1L, it.getLong(6))
        assertTrue(it.isNull(7))
        it.moveToNext()
        assertEquals("Bike EMI", it.getString(2))
        assertEquals(400_000L, it.getLong(3))
        assertEquals(5, it.getInt(4))
        assertEquals(21_184L, it.getLong(7))
    }
    // Goals: targets, what is already saved, the target month and the order.
    query(
        "SELECT id, name, targetPaise, savedPaise, targetYearMonth, priority, status " +
            "FROM goals ORDER BY id",
    ).use {
        assertEquals(2, it.count)
        it.moveToFirst()
        assertEquals("Manali", it.getString(1))
        assertEquals(4_000_000L, it.getLong(2))
        assertEquals(350_000L, it.getLong(3))
        assertEquals("2027-09", it.getString(4))
        assertEquals(1, it.getInt(5))
        assertEquals("active", it.getString(6))
        it.moveToNext()
        assertEquals(5_400_000L, it.getLong(2))
        assertEquals("Emergency fund", it.getString(1))
    }
}

/** The profile and the login state; not money, but still the user's data. */
internal fun SupportSQLiteDatabase.assertSettingsSurvived() {
    // The profile, including planPerSource: a preference this migration must not touch.
    query(
        "SELECT language, dailyFloorPaise, appLockEnabled, ageBand, occupation, " +
            "onboardingStep, noFixedCosts, planPerSource FROM profile",
    ).use {
        it.moveToFirst()
        assertEquals("ml", it.getString(0))
        assertEquals(20_000L, it.getLong(1))
        assertEquals(1, it.getInt(2))
        assertEquals("25_34", it.getString(3))
        assertEquals("salaried", it.getString(4))
        assertEquals("done", it.getString(5))
        assertEquals(0, it.getInt(6))
        assertEquals("the preference is kept, and says nothing about plans.mode", 1, it.getInt(7))
    }
    // The login state (FR-1) is not plan data, but it is still data.
    query("SELECT phoneE164, startedAtEpochMs FROM session").use {
        it.moveToFirst()
        assertEquals("hmac-abc", it.getString(0))
        assertEquals(1_795_000_000_000L, it.getLong(1))
    }
    query("SELECT failures, lockedUntilEpochMs FROM login_attempts").use {
        it.moveToFirst()
        assertEquals(2, it.getInt(0))
        assertEquals(1_795_000_600_000L, it.getLong(1))
    }
}
