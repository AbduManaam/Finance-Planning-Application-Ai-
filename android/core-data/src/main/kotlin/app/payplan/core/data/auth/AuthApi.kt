package app.payplan.core.data.auth

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.MalformedURLException
import java.net.URI
import java.net.URISyntaxException
import java.net.URL
import java.time.DateTimeException
import java.time.Instant

interface AuthTransport {
    suspend fun post(
        path: String,
        body: JSONObject,
    ): JSONObject
}

/** HTTPS only, no redirects or automatic POST retries, bounded bodies, no credential logging. */
class AuthApi(
    private val baseUrl: String,
) : AuthTransport {
    override suspend fun post(
        path: String,
        body: JSONObject,
    ): JSONObject =
        withContext(Dispatchers.IO) {
            val endpoint = endpoint(path)
            var connection: HttpURLConnection? = null
            try {
                val payload = body.toString().toByteArray(Charsets.UTF_8)
                connection =
                    (endpoint.openConnection() as HttpURLConnection).apply {
                        requestMethod = "POST"
                        instanceFollowRedirects = false
                        connectTimeout = CONNECT_TIMEOUT_MS
                        readTimeout = READ_TIMEOUT_MS
                        doOutput = true
                        // Streaming prevents HttpURLConnection from replaying a buffered refresh POST.
                        setFixedLengthStreamingMode(payload.size)
                        setRequestProperty("Content-Type", "application/json")
                    }
                connection.outputStream.use { it.write(payload) }
                readResponse(connection)
            } catch (_: IOException) {
                throw AuthUnavailable("Cannot reach login service")
            } catch (_: JSONException) {
                throw AuthUnavailable("Invalid auth response")
            } finally {
                connection?.disconnect()
            }
        }

    // Translate each URL-parser failure without exposing configured endpoints or allowing cleartext.
    @Suppress("ThrowsCount")
    private fun endpoint(path: String): URL {
        if (baseUrl.isBlank()) throw AuthUnavailable("Login is not configured")
        val url =
            try {
                URI(baseUrl.trimEnd('/') + "/v1/auth/" + path).toURL()
            } catch (_: URISyntaxException) {
                throw AuthUnavailable("Invalid API URL")
            } catch (_: MalformedURLException) {
                throw AuthUnavailable("Invalid API URL")
            } catch (_: IllegalArgumentException) {
                throw AuthUnavailable("Invalid API URL")
            }
        return url.takeIf { it.protocol == "https" && it.userInfo == null }
            ?: throw AuthUnavailable("HTTPS is required")
    }

    private fun readResponse(connection: HttpURLConnection): JSONObject {
        val status = connection.responseCode
        if (status == HttpURLConnection.HTTP_NO_CONTENT) return JSONObject()
        val success = status in HttpURLConnection.HTTP_OK until HttpURLConnection.HTTP_MULT_CHOICE
        val stream = if (success) connection.inputStream else connection.errorStream
        val bytes = stream?.use { it.readBytesBounded() } ?: throw AuthUnavailable("Empty auth response")
        val result = JSONObject(bytes.toString(Charsets.UTF_8))
        if (!success) reject(status, result)
        return result
    }

    private fun reject(
        status: Int,
        result: JSONObject,
    ): Nothing {
        if (status == HttpURLConnection.HTTP_UNAUTHORIZED || status == HTTP_TOO_MANY_REQUESTS) {
            throw AuthRejected(result.optString("error"), result.optInt("retry_after"), result.optInt("tries_left"))
        }
        throw AuthUnavailable("Login service unavailable")
    }

    private companion object {
        const val CONNECT_TIMEOUT_MS = 10_000
        const val READ_TIMEOUT_MS = 15_000
        const val HTTP_TOO_MANY_REQUESTS = 429
    }
}

private const val READ_BUFFER_BYTES = 4096
private const val MAX_RESPONSE_BYTES = 32768
private const val REFRESH_TOKEN_LENGTH = 43

private fun java.io.InputStream.readBytesBounded(): ByteArray {
    val out = java.io.ByteArrayOutputStream()
    val buffer = ByteArray(READ_BUFFER_BYTES)
    while (true) {
        val count = read(buffer)
        if (count < 0) break
        if (out.size() + count > MAX_RESPONSE_BYTES) throw IOException("Auth response too large")
        out.write(buffer, 0, count)
    }
    return out.toByteArray()
}

// A network/storage boundary: malformed JSON and out-of-range dates must fail closed.
@Suppress("ThrowsCount")
internal fun JSONObject.toSession(
    phone: PhoneNumber?,
    startedAt: Instant = Instant.now(),
): Session {
    try {
        val session =
            Session(
                phone,
                startedAt,
                getString("user_id"),
                getString("provider"),
                getString("access_token"),
                getString("refresh_token"),
                Instant.ofEpochSecond(getLong("expires_at")),
                Instant.ofEpochSecond(getLong("refresh_expires_at")),
            )
        val credentialsPresent =
            session.userId.isNotBlank() &&
                session.accessToken.isNotBlank() &&
                session.refreshToken.length == REFRESH_TOKEN_LENGTH
        val identityValid =
            session.provider in setOf("phone", "google") && session.refreshExpiresAt.isAfter(Instant.now())
        if (!credentialsPresent || !identityValid) throw AuthUnavailable("Invalid session")
        return session
    } catch (_: JSONException) {
        throw AuthUnavailable("Invalid session")
    } catch (_: DateTimeException) {
        throw AuthUnavailable("Invalid session expiry")
    }
}

class RemoteAuthRepository(
    private val api: AuthTransport,
    private val sessions: SecureSessionStore,
) : AuthRepository {
    override suspend fun requestOtp(phone: PhoneNumber) {
        api.post("otp", request().put("phone", phone.e164))
    }

    override suspend fun loginOtp(
        phone: PhoneNumber,
        code: String,
        now: Instant,
    ): Session = api.post("verify", request().put("phone", phone.e164).put("code", code)).toSession(phone, now)

    override suspend fun googleChallenge(): String {
        val nonce = api.post("google/challenge", request()).optString("nonce")
        if (nonce.length != REFRESH_TOKEN_LENGTH) throw AuthUnavailable("Invalid Google challenge")
        return nonce
    }

    override suspend fun loginGoogle(
        idToken: String,
        nonce: String,
    ): Session = api.post("google", request().put("id_token", idToken).put("nonce", nonce)).toSession(null)

    private suspend fun request(): JSONObject = JSONObject().put("device_id", sessions.deviceId())
}
