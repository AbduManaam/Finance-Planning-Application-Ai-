package app.payplan.core.data

import androidx.room.testing.MigrationTestHelper
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import app.payplan.core.data.db.PayPlanDatabase
import net.zetetic.database.sqlcipher.SupportOpenHelperFactory
import org.junit.Assert.assertEquals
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
}
