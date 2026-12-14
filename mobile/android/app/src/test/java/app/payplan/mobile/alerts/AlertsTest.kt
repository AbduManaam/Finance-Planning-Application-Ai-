package app.payplan.mobile.alerts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AlertsTest {
    private val hour = 60 * 60 * 1000L

    private fun alert(
        id: String,
        at: Long,
        kind: String = "bill",
        creditSince: Long? = null,
    ) = ScheduledAlert(id, kind, at, "Rent is due tomorrow", "₹12,000 due on 7 December.", creditSince)

    @Test
    fun `the schedule survives a round trip through JSON`() {
        val list = listOf(alert("bill:1:2026-12-07", 1_000), alert("salary:2026-12-07", 2_000, "salary", 500))
        assertEquals(list, Alerts.parse(Alerts.toJson(list)))
    }

    @Test
    fun `reads the app's JSON, with or without a credit time`() {
        val json =
            """[{"id":"weekly:2026-12-13","kind":"weekly","fireAt":10,"title":"Your week","body":"b"},""" +
                """{"id":"salary:2027-01-07","kind":"salary","fireAt":20,"title":"t","body":"b","creditSince":5}]"""
        val parsed = Alerts.parse(json)
        assertEquals(null, parsed[0].creditSinceMs)
        assertEquals(5L, parsed[1].creditSinceMs)
    }

    @Test
    fun `after a restart, future alerts are set again and recent missed ones show`() {
        val now = 100 * hour
        val plan =
            Alerts.rearm(
                listOf(
                    alert("old", now - 7 * hour),
                    alert("missed", now - 2 * hour),
                    alert("ahead", now + hour),
                ),
                now,
            )
        assertEquals(listOf("missed"), plan.showNow.map { it.id })
        assertEquals(listOf("ahead"), plan.arm.map { it.id })
    }

    @Test
    fun `FR-84 the pay-day reminder stays quiet once a salary credit came in, even early`() {
        val reminder = alert("salary:2026-12-07", 50 * hour, "salary", creditSince = 10 * hour)
        assertTrue(Alerts.skip(reminder, listOf(12 * hour)))
        assertFalse(Alerts.skip(reminder, listOf(9 * hour)))
        assertFalse(Alerts.skip(reminder, emptyList()))
    }

    @Test
    fun `only the salary reminder is ever skipped`() {
        assertFalse(Alerts.skip(alert("bill:1:2026-12-07", 50 * hour, creditSince = 0), listOf(12 * hour)))
    }

    @Test
    fun `FR-33 weekly unsorted SMS reminder skips when nothing waits`() {
        val reminder = alert("sms_unsorted:2026-12-13", 50 * hour, kind = Alerts.KIND_SMS_UNSORTED)
        assertTrue(Alerts.skipUnsorted(reminder, 0))
        assertFalse(Alerts.skipUnsorted(reminder, 2))
        assertFalse(Alerts.skipUnsorted(alert("weekly:2026-12-13", 50 * hour, kind = "weekly"), 0))
    }
}
