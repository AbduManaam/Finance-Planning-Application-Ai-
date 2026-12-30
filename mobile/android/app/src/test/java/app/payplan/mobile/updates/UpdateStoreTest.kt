package app.payplan.mobile.updates

import android.content.SharedPreferences
import app.payplan.sms.Sms
import app.payplan.sms.SmsResult
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.lang.reflect.Proxy

class UpdateStoreTest {
    private val values = mutableMapOf<String, Any?>()
    private val prefs: SharedPreferences = memory()
    private var now = 100L
    private var hits = 0
    private var status = 200
    private var payload = """[
        {"kind":"announcement","name":"news","locale":"en","value":"Hello","revision":1},
        {"kind":"flag","name":"home_calendar","locale":"en","value":"0","revision":1},
        {"kind":"parser","name":"bank","locale":"en","value":"HDFCBK|debit|charged","revision":1}
    ]"""
    private var onRequest: () -> Unit = {}
    private val client = OkHttpClient.Builder().addInterceptor { chain ->
        hits++
        val request = chain.request()
        assertEquals("https://feed.invalid/v1/updates", request.url.toString())
        assertEquals("GET", request.method)
        assertEquals(setOf("Accept"), request.headers.names())
        assertNull(request.body)
        onRequest()
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(status).message("test")
            .body(payload.toResponseBody("application/json".toMediaType())).build()
    }.build()
    private fun store(origin: String = "https://feed.invalid") = UpdateStore(prefs, origin, { now }) { client }
    private fun read(refresh: Boolean = true) = JSONObject(store().snapshot("en", refresh))
    private val sms = Sms("VM-HDFCBK", "INR 450 charged from A/C *1234", 1000L)

    @Test fun refreshCacheDismissalAndWithdrawal() {
        assertTrue(read(false).getBoolean("calendar"))
        assertEquals(0, hits)
        assertEquals(1, read().getJSONArray("notices").length())
        assertTrue(store().parser().parse(sms) is SmsResult.Transaction)
        store().dismiss("news:en:1")
        assertEquals(0, read().getJSONArray("notices").length())
        assertEquals(1, hits)
        val seed = values["seed"]
        assertTrue(JSONObject(store("").snapshot("en", true)).getBoolean("calendar"))
        assertEquals(1, hits)
        now += REFRESH_AFTER
        status = 503
        payload = "[]"
        assertFalse(read().getBoolean("calendar"))
        status = 200
        payload = "[{}]"
        assertFalse(read().getBoolean("calendar"))
        payload = "[]"
        assertTrue(read().getBoolean("calendar"))
        assertEquals(seed, values["seed"])
        assertTrue(store().parser().parse(sms) is SmsResult.Skipped)
        assertEquals(4, hits)
    }

    @Test fun expiredOrErasedDataCannotReturnFromCache() {
        assertFalse(read().getBoolean("calendar"))
        now += MAX_AGE
        assertTrue(read(false).getBoolean("calendar"))
        assertTrue(store().parser().parse(sms) is SmsResult.Skipped)
        onRequest = { store().clear() }
        assertTrue(read().getBoolean("calendar"))
        assertTrue(values.isEmpty())
    }

    private fun memory(): SharedPreferences {
        val type = SharedPreferences.Editor::class.java
        val editor = Proxy.newProxyInstance(type.classLoader, arrayOf(type)) { proxy, method, args ->
            when (method.name) {
                "putString", "putLong", "putStringSet" -> { values[args[0] as String] = args[1]; proxy }
                "clear" -> { values.clear(); proxy }
                "commit" -> true
                "apply" -> Unit
                else -> error(method.name)
            }
        }
        val pref = SharedPreferences::class.java
        return Proxy.newProxyInstance(pref.classLoader, arrayOf(pref)) { _, method, args ->
            when (method.name) {
                "getString", "getLong", "getStringSet" -> values[args[0] as String] ?: args[1]
                "edit" -> editor
                else -> error(method.name)
            }
        } as SharedPreferences
    }
}
