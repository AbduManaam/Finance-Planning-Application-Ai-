package app.payplan.app.ui.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.core.data.auth.AuthRejected
import app.payplan.core.data.auth.AuthUnavailable
import app.payplan.core.data.auth.Login
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.data.auth.RequestCodeResult
import app.payplan.core.data.auth.SignInCancelled
import app.payplan.core.data.auth.VerifyResult
import app.payplan.core.data.db.isStorageFailure
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.time.Clock
import java.time.Duration
import java.time.Instant
import javax.inject.Inject

sealed interface LoginError {
    data object InvalidPhone : LoginError

    data class WrongCode(
        val triesLeft: Int,
    ) : LoginError

    /** Locked for [minutesLeft] more minutes (rounded up); counts down while shown. */
    data class Locked(
        val minutesLeft: Int,
    ) : LoginError

    /** The phone's storage failed; the user can try again. */
    data object Unavailable : LoginError

    /** The login service cannot be reached (or does not exist yet in this build). */
    data object ServiceUnavailable : LoginError

    data object Rejected : LoginError

    data class RateLimited(
        val seconds: Int,
    ) : LoginError
}

data class LoginUiState(
    val phoneInput: String = "",
    /** Set once a code was sent: the screen asks for the code. */
    val phone: PhoneNumber? = null,
    val codeInput: String = "",
    val error: LoginError? = null,
    val busy: Boolean = false,
    /** Set once the session is stored: the screen closes itself (FR-1). */
    val signedIn: Boolean = false,
)

/**
 * Phone, then code (FR-1). The app is used without an account; signing in is
 * for backup, restore and paid features, so success closes the screen and
 * leaves everything else as it was. This view model belongs to that screen,
 * so it is gone once the screen is.
 */
@HiltViewModel
class LoginViewModel
    @Inject
    constructor(
        private val login: Login,
        private val clock: Clock,
    ) : ViewModel() {
        private val _state = MutableStateFlow(LoginUiState())
        val state: StateFlow<LoginUiState> = _state.asStateFlow()

        private var lockCountdown: Job? = null

        fun signInGoogle(tokenProvider: suspend (String) -> String?) {
            if (_state.value.busy) return
            runStep {
                login.google(tokenProvider)
                val change: (LoginUiState) -> LoginUiState = { LoginUiState(signedIn = true) }
                change
            }
        }

        fun onPhoneChange(input: String) {
            if (_state.value.busy) return
            val cleaned = input.filter { it.isDigit() || it == '+' || it == ' ' || it == '-' }.take(MAX_PHONE_CHARS)
            _state.update { it.copy(phoneInput = cleaned, error = null) }
        }

        fun sendCode() {
            val phone = PhoneNumber.parseIndian(_state.value.phoneInput)
            if (phone == null) {
                _state.update { it.copy(error = LoginError.InvalidPhone) }
                return
            }
            request(phone)
        }

        fun resendCode() {
            _state.value.phone?.let { request(it) }
        }

        fun changeNumber() {
            if (_state.value.busy) return
            lockCountdown?.cancel()
            _state.update { it.copy(phone = null, codeInput = "", error = null) }
        }

        /** Digits only; the sixth digit submits, so an auto-filled code logs in at once (FR-2). */
        fun onCodeChange(input: String) {
            val code = input.filter { it.isDigit() }.take(CODE_LENGTH)
            _state.update { it.copy(codeInput = code, error = it.error.takeIf { e -> e is LoginError.Locked }) }
            if (code.length == CODE_LENGTH) verify()
        }

        fun verify() {
            val current = _state.value
            val phone = current.phone ?: return
            if (current.busy || current.error is LoginError.Locked) return
            runStep {
                when (val result = login.verify(phone, current.codeInput)) {
                    VerifyResult.LoggedIn -> { _ -> LoginUiState(signedIn = true) }
                    VerifyResult.Malformed -> { state -> state }
                    is VerifyResult.WrongCode -> { state ->
                        state.copy(codeInput = "", error = LoginError.WrongCode(result.triesLeft))
                    }
                    is VerifyResult.Locked -> {
                        val error = startLock(result.until)
                        ({ state -> state.copy(codeInput = "", error = error) })
                    }
                }
            }
        }

        private fun request(phone: PhoneNumber) {
            if (_state.value.busy) return
            runStep {
                when (val result = login.requestCode(phone)) {
                    // A resend keeps a code that arrived meanwhile; a new number starts empty.
                    RequestCodeResult.Sent -> { state ->
                        val code = if (state.phone == phone) state.codeInput else ""
                        state.copy(phone = phone, codeInput = code, error = null)
                    }
                    is RequestCodeResult.Locked -> {
                        val error = startLock(result.until)
                        ({ state -> state.copy(error = error) })
                    }
                }
            }
        }

        /**
         * Runs one login step with the busy flag set. [step] returns a change
         * that is applied to the state as it is when the step ends. A full code
         * that arrived while busy (e.g. autofill during a resend) is then submitted.
         */
        private fun runStep(step: suspend () -> (LoginUiState) -> LoginUiState) {
            _state.update { it.copy(busy = true) }
            viewModelScope.launch {
                val change =
                    runCatching { step() }.getOrElse { e ->
                        val error =
                            when {
                                e is SignInCancelled -> null
                                e is AuthRejected ->
                                    when (e.reason) {
                                        "locked" -> startLock(clock.instant().plusSeconds(e.retryAfter.toLong()))
                                        "rate_limited" -> LoginError.RateLimited(e.retryAfter)
                                        "wrong_code" -> LoginError.WrongCode(e.triesLeft)
                                        else -> LoginError.Rejected
                                    }
                                e is AuthUnavailable -> LoginError.ServiceUnavailable
                                e.isStorageFailure() -> LoginError.Unavailable
                                else -> throw e
                            }
                        { state: LoginUiState -> state.copy(error = error, codeInput = "") }
                    }
                _state.update { change(it).copy(busy = false) }
                val now = _state.value
                if (now.phone != null && now.codeInput.length == CODE_LENGTH && now.error == null) verify()
            }
        }

        /**
         * Starts counting the lock down each minute; when it ends, the code can
         * be entered again. Returns the error to show now. Called from a step,
         * never from inside a state update (those may run more than once).
         */
        private fun startLock(until: Instant): LoginError.Locked {
            lockCountdown?.cancel()
            lockCountdown =
                viewModelScope.launch {
                    var left = Duration.between(clock.instant(), until)
                    while (left > Duration.ZERO) {
                        delay(left.toMillis().coerceAtMost(MINUTE_MS))
                        left = Duration.between(clock.instant(), until)
                        val next = if (left > Duration.ZERO) locked(left) else null
                        _state.update { s -> if (s.error is LoginError.Locked) s.copy(error = next) else s }
                    }
                }
            return locked(Duration.between(clock.instant(), until))
        }

        private fun locked(left: Duration): LoginError.Locked {
            val seconds = left.seconds.coerceAtLeast(1)
            return LoginError.Locked(minutesLeft = ((seconds + SECONDS_PER_MINUTE - 1) / SECONDS_PER_MINUTE).toInt())
        }

        private companion object {
            const val CODE_LENGTH = 6
            const val MAX_PHONE_CHARS = 16
            const val SECONDS_PER_MINUTE = 60L
            const val MINUTE_MS = 60_000L
        }
    }
