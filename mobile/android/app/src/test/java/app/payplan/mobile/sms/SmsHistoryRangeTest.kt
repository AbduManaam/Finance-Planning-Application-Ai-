package app.payplan.mobile.sms

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.ZoneId

class SmsHistoryRangeTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-15T10:20:00Z"), ZoneId.of("Asia/Kolkata"))

    @Test
    fun `day ranges include today and start at local midnight`() {
        for ((days, start) in listOf(30 to "2026-11-15", 60 to "2026-10-16", 90 to "2026-09-16")) {
            assertEquals(Instant.parse("${start}T18:30:00Z").toEpochMilli(), SmsCatchUp.historyStart(days, clock))
        }
        assertThrows(IllegalArgumentException::class.java) { SmsCatchUp.historyStart(365, clock) }
    }
}
