package app.payplan.core.data.db

import org.junit.Assert.assertFalse
import org.junit.Test

/** CLAUDE.md: never log PII. Rows are printed by crash reports and debug logs. */
class AuthEntitiesTest {
    @Test
    fun rowsNeverPrintTheFullPhoneNumber() {
        val rows =
            listOf(
                SessionEntity(phoneE164 = "+919876543210", startedAtEpochMs = 0),
                LoginAttemptsEntity("+919876543210", 2, null),
            )
        for (row in rows) {
            assertFalse(row.toString(), row.toString().contains("9876543210"))
        }
    }
}
