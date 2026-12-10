package app.payplan.core.data.auth

/**
 * The login service cannot be reached: no network, server down, or (until M10)
 * a release build, which has no login service yet.
 */
class AuthUnavailable(
    message: String,
    cause: Throwable? = null,
) : Exception(message, cause)

/**
 * Sends and checks one-time passwords (FR-1). The real one calls the `/v1/auth`
 * endpoints (M10). Both calls throw [AuthUnavailable] when the service cannot be reached.
 */
interface AuthRepository {
    /** Asks the server to send a code to [phone] by SMS. */
    suspend fun requestOtp(phone: PhoneNumber)

    /** True if [code] is the code sent to [phone]. */
    suspend fun verifyOtp(
        phone: PhoneNumber,
        code: String,
    ): Boolean
}

/**
 * Development stand-in until the backend login exists (M10): sends nothing and
 * accepts [CODE] for every number. Bound in debug builds only.
 */
class FakeAuthRepository : AuthRepository {
    override suspend fun requestOtp(phone: PhoneNumber) = Unit

    override suspend fun verifyOtp(
        phone: PhoneNumber,
        code: String,
    ): Boolean = code == CODE

    companion object {
        const val CODE = "123456"
    }
}

/** Release builds until M10: refuses every login, so a release can never use the fake. */
class NoAuthService : AuthRepository {
    override suspend fun requestOtp(phone: PhoneNumber): Unit = throw AuthUnavailable("no login service in this build")

    override suspend fun verifyOtp(
        phone: PhoneNumber,
        code: String,
    ): Boolean = throw AuthUnavailable("no login service in this build")
}
