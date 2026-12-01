package app.payplan.core.data.auth

/** Sends and checks one-time passwords (FR-1). The real one calls the `/v1/auth` endpoints (M10). */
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
 * accepts [CODE] for every number. Must be replaced before any release.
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
