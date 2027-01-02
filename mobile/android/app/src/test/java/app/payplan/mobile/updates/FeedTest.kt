package app.payplan.mobile.updates

import app.payplan.sms.Sms
import app.payplan.sms.SmsResult
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class FeedTest {
    private fun row(kind: String, name: String, text: String, lang: String = "en", rev: Int = 1) =
        JSONObject().put("kind", kind).put("name", name).put("locale", lang)
            .put("value", text).put("revision", rev).toString()

    private fun Feed.items(lang: String, closed: Set<String> = emptySet()) =
        JSONObject(view(lang, "install", closed)).getJSONArray("notices")

    @Test fun localizedDismissalRevisionAndWithdrawal() {
        val en = row("announcement", "news", "Hello")
        val ml = row("announcement", "news", "Hi ML", "ml")
        val feed = Feed.decode("[$en,$ml]")
        assertEquals("Hi ML", feed.items("ml").getJSONObject(0).getString("text"))
        assertEquals("Hello", feed.items("hi").getJSONObject(0).getString("text"))
        assertEquals(0, feed.items("ml", feed.keys()).length())
        val revised = row("announcement", "news", "New", rev = 2)
        assertEquals(1, Feed.decode("[$revised]").items("en", feed.keys()).length())
        val off = row("flag", "announcements", "0")
        assertEquals(0, Feed.decode("[$en,$off]").items("en").length())
        assertTrue(Feed.decode("[]").keys().isEmpty())
    }

    @Test fun stableRolloutAndDefaults() {
        val key = "home_calendar"
        fun cohort(percent: Int): Set<Int> {
            val flag = row("flag", key, percent.toString())
            val feed = Feed.decode("[$flag]")
            return (1..100).filter { feed.enabled(key, it.toString()) }.toSet()
        }
        assertTrue(cohort(0).isEmpty())
        assertEquals(100, cohort(100).size)
        assertEquals(cohort(30), cohort(30))
        assertTrue(cohort(30).size in 1..99)
        assertTrue(cohort(70).containsAll(cohort(30)))
        assertTrue(Feed.decode("[]").enabled(key, "x"))
    }

    @Test fun parserSwitch() {
        val rule = row("parser", "bank", "HDFCBK|debit|charged")
        val off = row("flag", "sms_parser_updates", "0")
        val sms = Sms("VM-HDFCBK", "INR 450 charged from A/C *1234", 1000)
        assertTrue(Feed.decode("[$rule]").parser("x").parse(sms) is SmsResult.Transaction)
        assertTrue(Feed.decode("[$rule,$off]").parser("x").parse(sms) is SmsResult.Skipped)
    }

    @Test fun invalidSnapshotsAndExpiry() {
        val flag = row("flag", "home_streak", "101")
        val rule = row("parser", "bank", ".*")
        val item = row("announcement", "notice", "test")
        val invalidRules = Feed.decode("[$rule,$item]")
        assertEquals(1, invalidRules.items("en").length())
        val sms = Sms("VM-HDFCBK", "INR 450 charged from A/C *1234", 1000)
        assertTrue(invalidRules.parser("x").parse(sms) is SmsResult.Skipped)
        listOf("{}", "[] garbage", "[$flag]", "[$item,$item]", " ".repeat(MAX_BYTES) + "[]")
            .forEach { assertTrue(runCatching { Feed.decode(it) }.isFailure) }
        assertFalse(fresh(0, 1, MAX_AGE))
        assertFalse(fresh(10, 9, MAX_AGE))
        assertTrue(fresh(10, MAX_AGE, MAX_AGE))
        assertFalse(fresh(10, MAX_AGE + 10, MAX_AGE))
    }
}
