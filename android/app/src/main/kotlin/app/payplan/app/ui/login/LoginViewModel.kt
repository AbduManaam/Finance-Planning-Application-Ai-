package app.payplan.app.ui.login

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.payplan.core.data.auth.Login
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.data.auth.RequestCodeResult
import app.payplan.core.data.auth.VerifyResult
import app.payplan.core.data.db.isStorageFailure
import dagger.hilt.android.lifecycle.HiltViewModel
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

    /** Locked for [minutesLeft] more minutes (rounded up). */
    data class Locked(
        val minutesLeft: Int,
    ) : LoginError

    /** The phone's storage failed; the user can try again. */
    data object Unavailable : LoginError
}

data class LoginUiState(
    val phoneInput: String = "",
    /** Set once a code was sent: the screen asks for the code. */
    val phone: PhoneNumber? = null,
    val codeInput: String = "",
    val error: LoginError? = null,
    val busy: Boolean = false,
)

/**
 * Phone, then code (FR-1). On success the session is stored and the app's
 * top-level state moves to Home by itself; this screen does not navigate.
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

        fun onPhoneChange(input: String) {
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
            _state.update { it.copy(phone = null, codeInput = "", error = null) }
        }

        /** Digits only; the sixth digit submits, so an auto-filled code logs in at once (FR-2). */
        fun onCodeChange(input: String) {
            val code = input.filter { it.isDigit() }.take(CODE_LENGTH)
            _state.update { it.copy(codeInput = code, error = null) }
            if (code.length == CODE_LENGTH) verify()
        }

        fun verify() {
            val current = _state.value
            val phone = current.phone ?: return
            if (current.busy) return
            runStep {
                when (val result = login.verify(phone, current.codeInput)) {
                    VerifyResult.LoggedIn, VerifyResult.Malformed -> { state -> state }
                    is VerifyResult.WrongCode -> { state ->
                        state.copy(codeInput = "", error = LoginError.WrongCode(result.triesLeft))
                    }
                    is VerifyResult.Locked -> { state -> state.copy(codeInput = "", error = locked(result.until)) }
                }
            }
        }

        private fun request(phone: PhoneNumber) {
            if (_state.value.busy) return
            runStep {
                when (val result = login.requestCode(phone)) {
                    RequestCodeResult.Sent -> { state -> state.copy(phone = phone, codeInput = "", error = null) }
                    is RequestCodeResult.Locked -> { state -> state.copy(error = locked(result.until)) }
                }
            }
        }

        /**
         * Runs one login step with the busy flag set. [step] returns a change
         * that is applied to the state as it is when the step ends.
         */
        private fun runStep(step: suspend () -> (LoginUiState) -> LoginUiState) {
            _state.update { it.copy(busy = true) }
            viewModelScope.launch {
                val change =
                    runCatching { step() }.getOrElse { e ->
                        if (!e.isStorageFailure()) throw e
                        { state: LoginUiState -> state.copy(error = LoginError.Unavailable) }
                    }
                _state.update { change(it).copy(busy = false) }
            }
        }

        private fun locked(until: Instant): LoginError.Locked {
            val seconds = Duration.between(clock.instant(), until).seconds.coerceAtLeast(1)
            return LoginError.Locked(minutesLeft = ((seconds + SECONDS_PER_MINUTE - 1) / SECONDS_PER_MINUTE).toInt())
        }

        private companion object {
            const val CODE_LENGTH = 6
            const val MAX_PHONE_CHARS = 16
            const val SECONDS_PER_MINUTE = 60L
        }
    }
