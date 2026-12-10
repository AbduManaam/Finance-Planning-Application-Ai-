package app.payplan.core.data.auth

import kotlinx.coroutines.flow.Flow
import java.time.Clock
import java.time.Duration
import java.time.Instant

/** Wrong codes so far for one number, and the end of its lock if it is locked. */
data class LoginAttempts(
    val failures: Int,
    val lockedUntil: Instant?,
) {
    companion object {
        val NONE = LoginAttempts(failures = 0, lockedUntil = null)
    }
}

/** Where [Login] keeps wrong-code counts; the app uses the encrypted database. */
interface LoginAttemptStore {
    suspend fun get(phone: PhoneNumber): LoginAttempts

    suspend fun set(
        phone: PhoneNumber,
        attempts: LoginAttempts,
    )
}

/** The signed-in user on this phone. Tokens arrive with the backend (M10). */
data class Session(
    val phone: PhoneNumber,
    val startedAt: Instant,
)

interface SessionStore {
    /** The session, or null when nobody is signed in. */
    fun observe(): Flow<Session?>

    suspend fun start(session: Session)

    suspend fun end()
}

sealed interface RequestCodeResult {
    data object Sent : RequestCodeResult

    data class Locked(
        val until: Instant,
    ) : RequestCodeResult
}

sealed interface VerifyResult {
    data object LoggedIn : VerifyResult

    /** Not six digits; does not count as a wrong try. */
    data object Malformed : VerifyResult

    data class WrongCode(
        val triesLeft: Int,
    ) : VerifyResult

    data class Locked(
        val until: Instant,
    ) : VerifyResult
}

/**
 * Phone + OTP login with the FR-1 lockout: 5 wrong codes lock that number for
 * 15 minutes (ADR-0002 T-4). The server enforces the same limit from M10; this
 * copy gives the user an immediate answer and works with the fake backend.
 * The lock uses the phone's clock, so moving the clock forward ends it early;
 * only the server's lock is a security boundary.
 */
class Login(
    private val auth: AuthRepository,
    private val attempts: LoginAttemptStore,
    private val sessions: SessionStore,
    private val clock: Clock,
) {
    suspend fun requestCode(phone: PhoneNumber): RequestCodeResult {
        activeLock(attempts.get(phone))?.let { return RequestCodeResult.Locked(it) }
        auth.requestOtp(phone)
        return RequestCodeResult.Sent
    }

    suspend fun verify(
        phone: PhoneNumber,
        code: String,
    ): VerifyResult {
        if (!otpFormat.matches(code)) return VerifyResult.Malformed
        val current = attempts.get(phone)
        val lock = activeLock(current)
        return when {
            lock != null -> VerifyResult.Locked(lock)
            auth.verifyOtp(phone, code) -> signIn(phone)
            else -> recordFailure(phone, current)
        }
    }

    private suspend fun signIn(phone: PhoneNumber): VerifyResult {
        attempts.set(phone, LoginAttempts.NONE)
        sessions.start(Session(phone, clock.instant()))
        return VerifyResult.LoggedIn
    }

    private suspend fun recordFailure(
        phone: PhoneNumber,
        current: LoginAttempts,
    ): VerifyResult {
        // A lock stores zero failures, so a lock that has run out starts a fresh count.
        val failures = current.failures + 1
        if (failures < MAX_FAILURES) {
            attempts.set(phone, LoginAttempts(failures = failures, lockedUntil = null))
            return VerifyResult.WrongCode(triesLeft = MAX_FAILURES - failures)
        }
        val until = clock.instant().plus(LOCK_DURATION)
        attempts.set(phone, LoginAttempts(failures = 0, lockedUntil = until))
        return VerifyResult.Locked(until)
    }

    private fun activeLock(attempts: LoginAttempts): Instant? = attempts.lockedUntil?.takeIf { clock.instant() < it }

    companion object {
        const val MAX_FAILURES = 5
        val LOCK_DURATION: Duration = Duration.ofMinutes(15)
        private val otpFormat = Regex("[0-9]{6}")
    }
}
