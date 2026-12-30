package app.payplan.mobile.updates

import android.content.Context
import android.content.SharedPreferences
import app.payplan.mobile.BuildConfig
import app.payplan.mobile.clearAndCheckCommit
import app.payplan.sms.SmsExtensions
import okhttp3.OkHttpClient
import okhttp3.Request
import java.util.UUID
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

internal fun fresh(saved: Long, now: Long, duration: Long) = saved > 0 && now >= saved && now - saved < duration

internal class UpdateStore(
    private val prefs: SharedPreferences,
    private val origin: String,
    private val clock: () -> Long = System::currentTimeMillis,
    private val client: () -> OkHttpClient = { http },
) {
    constructor(context: Context) : this(
        context.getSharedPreferences("payplan_public_updates", Context.MODE_PRIVATE),
        BuildConfig.UPDATES_ORIGIN,
    )

    private fun seed(): String = prefs.getString("seed", null).orEmpty()

    private fun saved(): Long =
        if (origin.isNotBlank() && prefs.getString("origin", "") == origin) prefs.getLong("at", 0) else 0

    private fun cached(): Feed {
        if (!fresh(saved(), clock(), MAX_AGE)) return Feed()
        return runCatching { Feed.decode(prefs.getString("feed", null) ?: return Feed()) }.getOrDefault(Feed())
    }

    fun parser(): SmsExtensions = runCatching {
        synchronized(lock) { cached().parser(seed()) }
    }.getOrElse { SmsExtensions() }

    fun snapshot(language: String, refresh: Boolean): String {
        if (refresh && origin.isNotEmpty() && !fresh(saved(), clock(), REFRESH_AFTER) &&
            fetching.compareAndSet(false, true)
        ) {
            try {
                val previous = synchronized(lock) { generation }
                val raw = download(origin, client())
                val next = Feed.decode(raw)
                synchronized(lock) {
                    if (previous == generation) {
                        val keep = dismissed().intersect(next.keys())
                        prefs.edit().putString("feed", raw).putString("origin", origin)
                            .putString("seed", seed().ifEmpty { UUID.randomUUID().toString() })
                            .putLong("at", clock()).putStringSet("dismissed", keep).apply()
                    }
                }
            } catch (_: Exception) {
                // Connectivity, malformed responses and unconfigured servers never block offline use.
            } finally {
                fetching.set(false)
            }
        }
        return synchronized(lock) { cached().view(language, seed(), dismissed()) }
    }

    private fun dismissed() = prefs.getStringSet("dismissed", emptySet()).orEmpty()

    fun dismiss(key: String) {
        synchronized(lock) {
            if (key in cached().keys()) prefs.edit().putStringSet("dismissed", dismissed() + key).apply()
        }
    }

    fun clear() {
        synchronized(lock) {
            generation++
            prefs.clearAndCheckCommit()
        }
    }

    companion object {
        private val lock = Any()
        private var generation = 0
        private val fetching = AtomicBoolean()
        // Dedicated client has no cookie jar, authentication interceptors or automatic redirects.
        private val http by lazy {
            OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
                .callTimeout(8, TimeUnit.SECONDS).build()
        }

        private fun download(origin: String, http: OkHttpClient): String {
            val request = Request.Builder().url("$origin/v1/updates").header("Accept", "application/json").build()
            require(request.url.isHttps)
            return http.newCall(request).execute().use { response ->
                val body = requireNotNull(response.body)
                require(response.code == 200 && body.contentType()?.subtype == "json")
                require(body.contentLength() <= MAX_BYTES)
                val source = body.source()
                require(!source.request(MAX_BYTES + 1L))
                source.readByteArray().decodeToString(throwOnInvalidSequence = true)
            }
        }
    }
}
