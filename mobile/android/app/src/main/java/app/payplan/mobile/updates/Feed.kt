package app.payplan.mobile.updates

import app.payplan.sms.SmsExtensions
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest

internal const val MAX_BYTES = 128 * 1024
internal const val MAX_AGE = 7 * 24 * 60 * 60 * 1000L
internal const val REFRESH_AFTER = 60 * 60 * 1000L

internal data class Notice(val name: String, val locale: String, val value: String, val revision: Long) {
    val key = "$name:$locale:$revision"
}

internal class Feed(
    private val flags: Map<String, Int> = emptyMap(),
    private val notices: List<Notice> = emptyList(),
    private val extensions: SmsExtensions? = null,
) {
    fun enabled(name: String, seed: String): Boolean {
        val percent = flags[name] ?: return true
        val hash = MessageDigest.getInstance("SHA-256").digest("$seed:$name".toByteArray())
        val bucket = ((hash[0].toInt() and 255) * 256 + (hash[1].toInt() and 255)) * 100 / 65536
        return bucket < percent
    }

    fun parser(seed: String) =
        extensions?.takeIf { enabled("sms_parser_updates", seed) } ?: SmsExtensions()

    fun view(language: String, seed: String, dismissed: Set<String>): String {
        val visible = notices.groupBy { it.name }.values.mapNotNull { group ->
            group.find { it.locale == language } ?: group.find { it.locale == "en" }
        }.filterNot { it.key in dismissed }
        val items = JSONArray()
        if (enabled("announcements", seed)) {
            visible.forEach { items.put(JSONObject().put("key", it.key).put("text", it.value)) }
        }
        return JSONObject().put("calendar", enabled("home_calendar", seed))
            .put("streak", enabled("home_streak", seed)).put("notices", items).toString()
    }

    fun keys() = notices.map { it.key }.toSet()

    companion object {
        private val NAME = Regex("[a-z][a-z0-9_-]{1,47}")
        private val PERCENT = Regex("0|[1-9][0-9]?|100")
        private val FLAGS = setOf("home_calendar", "home_streak", "announcements", "sms_parser_updates")

        // A successful empty feed withdraws everything. An invalid snapshot never replaces a valid one.
        fun decode(raw: String): Feed {
            require(raw.toByteArray().size <= MAX_BYTES)
            val tokener = org.json.JSONTokener(raw)
            val entries = tokener.nextValue() as JSONArray
            require(tokener.nextClean() == 0.toChar() && entries.length() <= 256)
            val notices = mutableListOf<Notice>()
            val flags = mutableMapOf<String, Int>()
            val formats = mutableListOf<String>()
            val seen = mutableSetOf<String>()
            for (index in 0 until entries.length()) {
                val row = entries.getJSONObject(index)
                val kind = row.get("kind") as String
                if (kind !in setOf("flag", "announcement", "parser")) continue
                val name = row.get("name") as String
                val locale = row.get("locale") as String
                val text = row.get("value") as String
                val revision = row.get("revision")
                require(revision is Int || revision is Long)
                val version = (revision as Number).toLong()
                require(version > 0 && NAME.matches(name) && locale in setOf("en", "ml", "hi"))
                require(seen.add("$kind:$name:$locale"))
                require(text.isNotBlank() && text.codePointCount(0, text.length) <= 600 && '\u0000' !in text)
                when (kind) {
                    "announcement" -> notices.add(Notice(name, locale, text, version))
                    "flag" -> if (name in FLAGS) {
                        require(locale == "en" && PERCENT.matches(text))
                        flags[name] = text.toInt()
                    }
                    "parser" -> formats.addAll(text.trim().lines())
                }
            }
            // A bad rule must never block a rollout change or a withdrawal.
            val extensions = try {
                if (formats.isEmpty()) null else SmsExtensions(formats)
            } catch (_: IllegalArgumentException) {
                null
            }
            return Feed(flags, notices, extensions)
        }
    }
}
