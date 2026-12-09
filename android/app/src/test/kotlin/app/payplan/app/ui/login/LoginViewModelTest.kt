package app.payplan.app.ui.login

import app.payplan.app.MainDispatcherRule
import app.payplan.core.data.auth.AuthRepository
import app.payplan.core.data.auth.FakeAuthRepository
import app.payplan.core.data.auth.Login
import app.payplan.core.data.auth.LoginAttemptStore
import app.payplan.core.data.auth.LoginAttempts
import app.payplan.core.data.auth.NoAuthService
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.data.auth.Session
import app.payplan.core.data.auth.SessionStore
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.io.IOException
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset

private class MemoryAttempts : LoginAttemptStore {
    val rows = mutableMapOf<PhoneNumber, LoginAttempts>()
    var failure: Throwable? = null

    override suspend fun get(phone: PhoneNumber): LoginAttempts {
        failure?.let { throw it }
        return rows[phone] ?: LoginAttempts.NONE
    }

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

@OptIn(ExperimentalCoroutinesApi::class)
class LoginViewModelTest {
    @get:Rule val main = MainDispatcherRule()

    private val clock = Clock.fixed(Instant.parse("2026-12-01T10:00:00Z"), ZoneOffset.UTC)
    private val attempts = MemoryAttempts()
    private val sessions = MemorySessions()
    private val vm = LoginViewModel(Login(FakeAuthRepository(), attempts, sessions, clock), clock)

    private fun reachCodeStep() {
        vm.onPhoneChange("98765 43210")
        vm.sendCode()
    }

    @Test
    fun googleSignInCreatesAPhonelessSessionAndCancellationLeavesItEmpty() =
        runTest {
            val googleSession = Session(null, clock.instant(), userId = "google-user", provider = "google")
            val googleAuth =
                object : AuthRepository {
                    override suspend fun requestOtp(phone: PhoneNumber) = Unit

                    override suspend fun loginOtp(
                        phone: PhoneNumber,
                        code: String,
                        now: Instant,
                    ): Session? = null

                    override suspend fun googleChallenge() = "server-nonce"

                    override suspend fun loginGoogle(
                        idToken: String,
                        nonce: String,
                    ): Session {
                        assertEquals("server-nonce", nonce)
                        assertEquals("verified-by-server", idToken)
                        return googleSession
                    }
                }
            val google = LoginViewModel(Login(googleAuth, attempts, sessions, clock), clock)
            google.signInGoogle { null }
            advanceUntilIdle()
            assertNull(sessions.session.value)
            assertNull(google.state.value.error)
            assertFalse(google.state.value.busy)
            google.signInGoogle { nonce ->
                assertEquals("server-nonce", nonce)
                "verified-by-server"
            }
            advanceUntilIdle()
            assertEquals(googleSession, sessions.session.value)
            assertTrue(google.state.value.signedIn)
        }

    @Test
    fun serverLockIsShownWithoutTrustingLocalAttemptCount() =
        runTest {
            val server =
                object : AuthRepository {
                    override suspend fun requestOtp(phone: PhoneNumber): Unit =
                        throw app.payplan.core.data.auth
                            .AuthRejected("locked", retryAfter = 900)

                    override suspend fun loginOtp(
                        phone: PhoneNumber,
                        code: String,
                        now: Instant,
                    ): Session? = null
                }
            val login = LoginViewModel(Login(server, attempts, sessions, clock), clock)
            login.onPhoneChange("9876543210")
            login.sendCode()
            runCurrent()
            assertEquals(LoginError.Locked(15), login.state.value.error)
            assertNull(sessions.session.value)
            login.changeNumber()
        }

    @Test
    fun anInvalidNumberIsExplainedAndNoCodeIsRequested() {
        vm.onPhoneChange("12345")
        vm.sendCode()
        assertEquals(LoginError.InvalidPhone, vm.state.value.error)
        assertNull(vm.state.value.phone)
    }

    @Test
    fun aValidNumberMovesToTheCodeStep() {
        reachCodeStep()
        assertEquals(PhoneNumber.parseIndian("9876543210"), vm.state.value.phone)
        assertFalse(vm.state.value.busy)
    }

    @Test
    fun theSixthDigitSubmitsAndTheRightCodeSignsIn() {
        reachCodeStep()
        vm.onCodeChange("12345")
        assertNull(sessions.session.value)
        vm.onCodeChange("123456")
        assertNotNull(sessions.session.value)
    }

    @Test
    fun aWrongCodeClearsTheFieldAndShowsTriesLeft() {
        reachCodeStep()
        vm.onCodeChange("000000")
        assertEquals(LoginError.WrongCode(triesLeft = 4), vm.state.value.error)
        assertEquals("", vm.state.value.codeInput)
    }

    @Test
    fun theFifthWrongCodeShowsTheLockInMinutes() {
        reachCodeStep()
        repeat(5) { vm.onCodeChange("000000") }
        assertEquals(LoginError.Locked(minutesLeft = 15), vm.state.value.error)
        assertNull(sessions.session.value)
    }

    @Test
    fun onlyDigitsAreKeptInTheCode() {
        reachCodeStep()
        vm.onCodeChange("12 a-3")
        assertEquals("123", vm.state.value.codeInput)
    }

    @Test
    fun changeNumberGoesBackToThePhoneStep() {
        reachCodeStep()
        vm.changeNumber()
        assertNull(vm.state.value.phone)
        assertEquals("98765 43210", vm.state.value.phoneInput)
    }

    @Test
    fun aSuccessfulLoginSaysSoAndKeepsNothingTyped() {
        // FR-1: the screen is reached from Settings and closes itself on success, so the
        // number and code go with it. `signedIn` is what tells the screen to close.
        reachCodeStep()
        vm.onCodeChange("123456")
        assertEquals(LoginUiState(signedIn = true), vm.state.value)
    }

    @Test
    fun aMissingLoginServiceIsExplained() {
        val noService = LoginViewModel(Login(NoAuthService(), attempts, sessions, clock), clock)
        noService.onPhoneChange("9876543210")
        noService.sendCode()
        assertEquals(LoginError.ServiceUnavailable, noService.state.value.error)
        assertFalse(noService.state.value.busy)
    }

    @Test
    fun theLockCountsDownAndThenTheCodeCanBeEnteredAgain() =
        runTest {
            val start = Instant.parse("2026-12-01T10:00:00Z")
            val virtualClock =
                object : Clock() {
                    override fun instant(): Instant = start.plusMillis(testScheduler.currentTime)

                    override fun getZone() = ZoneOffset.UTC

                    override fun withZone(zone: java.time.ZoneId?) = this
                }
            val locking = LoginViewModel(Login(FakeAuthRepository(), attempts, sessions, virtualClock), virtualClock)
            locking.onPhoneChange("9876543210")
            locking.sendCode()
            repeat(5) { locking.onCodeChange("000000") }
            assertEquals(LoginError.Locked(minutesLeft = 15), locking.state.value.error)

            advanceTimeBy(Duration.ofMinutes(1).toMillis())
            runCurrent()
            assertEquals(LoginError.Locked(minutesLeft = 14), locking.state.value.error)

            advanceTimeBy(Duration.ofMinutes(14).toMillis())
            runCurrent()
            assertNull("the lock has ended", locking.state.value.error)
            locking.onCodeChange("123456")
            assertNotNull(sessions.session.value)
        }

    @Test
    fun aCodeAutoFilledDuringAResendIsSubmittedWhenTheResendEnds() =
        runTest {
            val slowSend =
                object : AuthRepository {
                    override suspend fun requestOtp(phone: PhoneNumber) = delay(1_000)

                    override suspend fun loginOtp(
                        phone: PhoneNumber,
                        code: String,
                        now: Instant,
                    ): Session? = if (code == FakeAuthRepository.CODE) Session(phone, now) else null
                }
            val slow = LoginViewModel(Login(slowSend, attempts, sessions, clock), clock)
            slow.onPhoneChange("9876543210")
            slow.sendCode()
            advanceUntilIdle()

            slow.resendCode()
            assertTrue(slow.state.value.busy)
            slow.onCodeChange("123456") // autofill while the resend runs
            assertNull(sessions.session.value)

            advanceUntilIdle()
            assertNotNull("submitted once the resend ended", sessions.session.value)
        }

    @Test
    fun aStorageFailureIsShownNotACrash() {
        attempts.failure = IOException("disk full")
        reachCodeStep()
        assertEquals(LoginError.Unavailable, vm.state.value.error)
        assertFalse(vm.state.value.busy)
    }
}
