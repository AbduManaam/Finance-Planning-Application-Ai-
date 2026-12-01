package app.payplan.app.ui.login

import app.payplan.app.MainDispatcherRule
import app.payplan.core.data.auth.FakeAuthRepository
import app.payplan.core.data.auth.Login
import app.payplan.core.data.auth.LoginAttemptStore
import app.payplan.core.data.auth.LoginAttempts
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.data.auth.Session
import app.payplan.core.data.auth.SessionStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import java.io.IOException
import java.time.Clock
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
    fun aStorageFailureIsShownNotACrash() {
        attempts.failure = IOException("disk full")
        reachCodeStep()
        assertEquals(LoginError.Unavailable, vm.state.value.error)
        assertFalse(vm.state.value.busy)
    }
}
