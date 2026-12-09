package app.payplan.core.data.auth

import java.time.Instant

class SignInCancelled : Exception()

class AuthRejected(
    val reason: String,
    val retryAfter: Int = 0,
    val triesLeft: Int = 0,
) : Exception("Authentication rejected")

/**
 * The login service cannot be reached, or its provider configuration is missing.
 */
class AuthUnavailable(
    message: String,
    cause: Throwable? = null,
) : Exception(message, cause)

/**
 * Sends and checks one-time passwords (FR-1). The real one calls the `/v1/auth`
 * endpoints. Both calls throw [AuthUnavailable] when the service cannot be reached.
 */
interface AuthRepository {
    /** Asks the server to send a code to [phone] by SMS. */
    suspend fun requestOtp(phone: PhoneNumber)

    suspend fun loginOtp(
        phone: PhoneNumber,
        code: String,
        now: Instant,
    ): Session?

    suspend fun googleChallenge(): String = throw AuthUnavailable("Google login is not configured")

    suspend fun loginGoogle(
        idToken: String,
        nonce: String,
    ): Session = throw AuthUnavailable("Google login is not configured")
}

/**
 * Test stand-in: sends nothing and accepts [CODE]. Never bound in installed builds.
 */
class FakeAuthRepository : AuthRepository {
    override suspend fun requestOtp(phone: PhoneNumber) = Unit

    override suspend fun loginOtp(
        phone: PhoneNumber,
        code: String,
        now: Instant,
    ): Session? = if (code == CODE) Session(phone, now) else null

    companion object {
        const val CODE = "123456"
    }
}

/** Test double for unavailable authentication; refuses every login. */
class NoAuthService : AuthRepository {
    override suspend fun requestOtp(phone: PhoneNumber): Unit = throw AuthUnavailable("no login service in this build")

    override suspend fun loginOtp(
        phone: PhoneNumber,
        code: String,
        now: Instant,
    ): Session? = throw AuthUnavailable("no login service in this build")
}
