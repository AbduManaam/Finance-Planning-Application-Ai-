package app.payplan.mobile.alerts

import org.json.JSONArray
import org.json.JSONObject

/**
 * One money alert worked out by the app (FR-42, FR-43, FR-84): its words are
 * final, so the phone only has to show it at [fireAtMs].
 */
data class ScheduledAlert(
    val id: String,
    val kind: String,
    val fireAtMs: Long,
    val title: String,
    val body: String,
    /** Salary reminder: skipped when a bank SMS credit came in at or after this time. */
    val creditSinceMs: Long?,
)

/** What to do with the saved schedule after a restart or an app update. */
data class Rearm(
    /** Missed while the phone was off, recently enough to still matter. */
    val showNow: List<ScheduledAlert>,
    /** Still ahead: set again. */
    val arm: List<ScheduledAlert>,
)

/** Pure parts of the alerts, so they run in JVM unit tests. */
object Alerts {
    const val KIND_SALARY = "salary"
    const val KIND_SMS_UNSORTED = "sms_unsorted"

    /** An alert missed by up to this much (phone off, app updated) still shows. */
    const val LATE_GRACE_MS = 6 * 60 * 60 * 1000L

    /** Reads the app's JSON list; anything malformed is a bug in the app and throws. */
    fun parse(json: String): List<ScheduledAlert> {
        val array = JSONArray(json)
        return (0 until array.length()).map { i ->
            val o = array.getJSONObject(i)
            ScheduledAlert(
                id = o.getString("id"),
                kind = o.getString("kind"),
                fireAtMs = o.getLong("fireAt"),
                title = o.getString("title"),
                body = o.getString("body"),
                creditSinceMs = if (o.has("creditSince") && !o.isNull("creditSince")) o.getLong("creditSince") else null,
            )
        }
    }

    fun toJson(alerts: List<ScheduledAlert>): String {
        val array = JSONArray()
        alerts.forEach { a ->
            array.put(
                JSONObject()
                    .put("id", a.id)
                    .put("kind", a.kind)
                    .put("fireAt", a.fireAtMs)
                    .put("title", a.title)
                    .put("body", a.body)
                    .apply { a.creditSinceMs?.let { put("creditSince", it) } },
            )
        }
        return array.toString()
    }

    fun rearm(
        alerts: List<ScheduledAlert>,
        nowMs: Long,
    ): Rearm =
        Rearm(
            showNow = alerts.filter { it.fireAtMs <= nowMs && nowMs - it.fireAtMs <= LATE_GRACE_MS },
            arm = alerts.filter { it.fireAtMs > nowMs },
        )

    /**
     * FR-84: the pay-day reminder is the quieter fallback, so it stays silent
     * once a credit SMS was seen since [ScheduledAlert.creditSinceMs]. Credit
     * times are the SMS's own times, so a salary paid early still counts.
     */
    fun skip(
        alert: ScheduledAlert,
        creditTimesMs: List<Long>,
    ): Boolean {
        val since = alert.creditSinceMs ?: return false
        return alert.kind == KIND_SALARY && creditTimesMs.any { it >= since }
    }

    /**
     * FR-33: the weekly unsorted SMS reminder fires only when SMS tracking
     * is on and there is at least one waiting or unsorted SMS left to review.
     */
    fun skipUnsorted(
        alert: ScheduledAlert,
        waitingOrUnsortedCount: Int,
    ): Boolean = alert.kind == KIND_SMS_UNSORTED && waitingOrUnsortedCount <= 0

    /** A stable request code for an alert's alarm. */
    fun requestCode(id: String): Int = id.hashCode()
}
