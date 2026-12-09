package app.payplan.core.data.auth

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

private class TestClock(
    var now: Instant = Instant.parse("2026-12-01T10:00:00Z"),
) : Clock() {
    override fun instant(): Instant = now

    override fun getZone() = ZoneOffset.UTC

    override fun withZone(zone: java.time.ZoneId?) = this

    fun advance(duration: Duration) {
        now = now.plus(duration)
    }
}

private class MemoryAttempts : LoginAttemptStore {
    val rows = mutableMapOf<PhoneNumber, LoginAttempts>()

    override suspend fun get(phone: PhoneNumber) = rows[phone] ?: LoginAttempts.NONE

    override suspend fun set(
        phone: PhoneNumber,
        attempts: LoginAttempts,
    ) {
        rows[phone] = attempts
    }
}

private class MemorySessions : SessionStore {
    val session = MutableStateFlow<Session?>(null)

    override fun observe(): Flow<Session?> = session

    override suspend fun start(session: Session) {
        this.session.value = session
    }

    override suspend fun end() {
        session.value = null
    }
}

private class CountingAuth : AuthRepository {
    var sent = 0

    override suspend fun requestOtp(phone: PhoneNumber) {
        sent++
    }

    override suspend fun loginOtp(
        phone: PhoneNumber,
        code: String,
        now: Instant,
    ): Session? = if (code == FakeAuthRepository.CODE) Session(phone, now) else null
}

/** FR-1: a valid OTP logs in; a wrong OTP shows an error; 5 wrong tries lock for 15 min (ADR-0002 T-4). */
class LoginTest {
    private val clock = TestClock()
    private val auth = CountingAuth()
    private val attempts = MemoryAttempts()
    private val sessions = MemorySessions()
    private val login = Login(auth, attempts, sessions, clock)
    private val phone = PhoneNumber.parseIndian("9876543210")!!
    private val otherPhone = PhoneNumber.parseIndian("9123456789")!!

    private fun wrong(times: Int): VerifyResult =
        runBlocking { (1..times).map { login.verify(phone, "000000") }.last() }

    @Test
    fun theRightCodeLogsInAndStartsASession() =
        runBlocking {
            assertEquals(RequestCodeResult.Sent, login.requestCode(phone))
            assertEquals(1, auth.sent)
            assertEquals(VerifyResult.LoggedIn, login.verify(phone, "123456"))
            assertEquals(Session(phone, clock.now), sessions.session.value)
        }

    @Test
    fun aWrongCodeSaysHowManyTriesAreLeft() {
        assertEquals(VerifyResult.WrongCode(triesLeft = 4), wrong(1))
        assertEquals(VerifyResult.WrongCode(triesLeft = 1), wrong(3))
        assertNull(sessions.session.value)
    }

    @Test
    fun theFifthWrongCodeLocksTheNumberForFifteenMinutes() =
        runBlocking {
            val until = clock.now.plus(Duration.ofMinutes(15))
            assertEquals(VerifyResult.Locked(until), wrong(5))

            // Even the right code is refused while locked, and no new code is sent.
            assertEquals(VerifyResult.Locked(until), login.verify(phone, "123456"))
            assertEquals(RequestCodeResult.Locked(until), login.requestCode(phone))
            assertEquals(0, auth.sent)
            assertNull(sessions.session.value)
        }

    @Test
    fun theLockEndsAfterFifteenMinutesWithAFreshCount() =
        runBlocking {
            wrong(5)
            clock.advance(Duration.ofMinutes(15).minusSeconds(1))
            assertEquals(VerifyResult.Locked(clock.now.plusSeconds(1)), login.verify(phone, "123456"))

            clock.advance(Duration.ofSeconds(1))
            assertEquals(VerifyResult.WrongCode(triesLeft = 4), login.verify(phone, "000000"))
            assertEquals(VerifyResult.LoggedIn, login.verify(phone, "123456"))
        }

    @Test
    fun aSuccessfulLoginResetsTheCount() =
        runBlocking {
            wrong(4)
            login.verify(phone, "123456")
            assertEquals(VerifyResult.WrongCode(triesLeft = 4), login.verify(phone, "000000"))
        }

    @Test
    fun theLockIsPerNumber() =
        runBlocking {
            wrong(5)
            assertEquals(RequestCodeResult.Sent, login.requestCode(otherPhone))
            assertEquals(VerifyResult.LoggedIn, login.verify(otherPhone, "123456"))
        }

    @Test
    fun aCodeThatIsNotSixDigitsIsNotCountedAsATry() =
        runBlocking {
            for (code in listOf("", "12345", "1234567", "12a456")) {
                assertEquals(code, VerifyResult.Malformed, login.verify(phone, code))
            }
            assertEquals(LoginAttempts.NONE, attempts.get(phone))
        }
}
