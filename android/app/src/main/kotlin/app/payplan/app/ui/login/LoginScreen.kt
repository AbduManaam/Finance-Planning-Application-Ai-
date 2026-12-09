package app.payplan.app.ui.login

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.tooling.preview.Preview
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.payplan.app.R
import app.payplan.core.data.auth.PhoneNumber
import app.payplan.core.ui.theme.PayPlanTheme
import app.payplan.core.ui.theme.Spacing

@Composable
fun LoginRoute(
    onDone: () -> Unit,
    viewModel: LoginViewModel = hiltViewModel(),
) {
    val context = LocalContext.current
    val state by viewModel.state.collectAsStateWithLifecycle()
    LaunchedEffect(state.signedIn) { if (state.signedIn) onDone() }
    LoginScreen(
        state = state,
        actions =
            LoginActions(
                onPhoneChange = viewModel::onPhoneChange,
                onSendCode = viewModel::sendCode,
                onCodeChange = viewModel::onCodeChange,
                onVerify = viewModel::verify,
                onResend = viewModel::resendCode,
                onChangeNumber = viewModel::changeNumber,
                onBack = onDone,
                onGoogle = { viewModel.signInGoogle { nonce -> googleToken(context, nonce) } },
            ),
        showDevCode = false,
    )
}

/** Everything the login screen can ask for. */
data class LoginActions(
    val onPhoneChange: (String) -> Unit = {},
    val onSendCode: () -> Unit = {},
    val onCodeChange: (String) -> Unit = {},
    val onVerify: () -> Unit = {},
    val onResend: () -> Unit = {},
    val onChangeNumber: () -> Unit = {},
    val onBack: () -> Unit = {},
    val onGoogle: () -> Unit = {},
)

/** FR-1: mobile number, then the 6-digit code. Only for backup, restore and paid features. */
@Composable
fun LoginScreen(
    state: LoginUiState,
    actions: LoginActions,
    modifier: Modifier = Modifier,
    showDevCode: Boolean = false,
) {
    Column(
        modifier = modifier.verticalScroll(rememberScrollState()).safeDrawingPadding().padding(Spacing.xl),
        verticalArrangement = Arrangement.spacedBy(Spacing.md),
    ) {
        TextButton(onClick = actions.onBack) { Text(stringResource(R.string.navigate_back)) }
        Text(
            text = stringResource(R.string.app_name),
            style = MaterialTheme.typography.headlineMedium,
            color = MaterialTheme.colorScheme.primary,
        )
        Text(text = stringResource(R.string.login_why), style = MaterialTheme.typography.bodyMedium)
        val phone = state.phone
        if (phone == null) {
            PhoneStep(state, actions)
        } else {
            CodeStep(phone, state, actions, showDevCode)
        }
        TextButton(onClick = actions.onBack, enabled = !state.busy) {
            Text(stringResource(R.string.login_continue_without_account))
        }
        Text(stringResource(R.string.login_optional_note), style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun PhoneStep(
    state: LoginUiState,
    actions: LoginActions,
) {
    Text(text = stringResource(R.string.login_title), style = MaterialTheme.typography.titleLarge)
    OutlinedButton(onClick = actions.onGoogle, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) {
        Text(stringResource(R.string.login_google))
    }
    Text(stringResource(R.string.login_or))
    OutlinedTextField(
        value = state.phoneInput,
        onValueChange = actions.onPhoneChange,
        label = { Text(stringResource(R.string.login_phone_label)) },
        prefix = { Text("+91 ") },
        singleLine = true,
        enabled = !state.busy,
        isError = state.error != null,
        supportingText = state.error?.let { { ErrorText(it) } },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone, imeAction = ImeAction.Send),
        keyboardActions = KeyboardActions(onSend = { actions.onSendCode() }),
        modifier = Modifier.fillMaxWidth().semantics { contentType = ContentType.PhoneNumber },
    )
    Button(onClick = actions.onSendCode, enabled = !state.busy, modifier = Modifier.fillMaxWidth()) {
        Text(stringResource(R.string.login_send_code))
    }
}

@Composable
private fun CodeStep(
    phone: PhoneNumber,
    state: LoginUiState,
    actions: LoginActions,
    showDevCode: Boolean,
) {
    Text(
        text = stringResource(R.string.login_code_title, phone.masked()),
        style = MaterialTheme.typography.titleLarge,
    )
    OutlinedTextField(
        value = state.codeInput,
        onValueChange = actions.onCodeChange,
        label = { Text(stringResource(R.string.login_code_label)) },
        singleLine = true,
        isError = state.error != null,
        supportingText = state.error?.let { { ErrorText(it) } },
        enabled = !state.busy && state.error !is LoginError.Locked,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { actions.onVerify() }),
        // Lets the keyboard or autofill offer the code from the SMS (FR-2).
        modifier = Modifier.fillMaxWidth().semantics { contentType = ContentType.SmsOtpCode },
    )
    if (showDevCode) {
        Text(text = stringResource(R.string.login_dev_hint), style = MaterialTheme.typography.bodyMedium)
    }
    Button(
        onClick = actions.onVerify,
        enabled = !state.busy && state.codeInput.length == CODE_LENGTH && state.error !is LoginError.Locked,
    ) { Text(stringResource(R.string.login_verify)) }
    TextButton(onClick = actions.onResend, enabled = !state.busy) { Text(stringResource(R.string.login_resend)) }
    TextButton(onClick = actions.onChangeNumber, enabled = !state.busy) {
        Text(stringResource(R.string.login_change_number))
    }
}

@Composable
private fun ErrorText(error: LoginError) {
    Text(
        when (error) {
            LoginError.InvalidPhone -> stringResource(R.string.login_invalid_phone)
            is LoginError.WrongCode ->
                pluralStringResource(R.plurals.login_wrong_code, error.triesLeft, error.triesLeft)
            is LoginError.Locked ->
                pluralStringResource(R.plurals.login_locked, error.minutesLeft, error.minutesLeft)
            LoginError.Unavailable -> stringResource(R.string.login_unavailable)
            LoginError.ServiceUnavailable -> stringResource(R.string.login_service_unavailable)
            LoginError.Rejected -> stringResource(R.string.login_rejected)
            is LoginError.RateLimited -> stringResource(R.string.login_rate_limited, error.seconds)
        },
    )
}

private const val CODE_LENGTH = 6

@Preview(showBackground = true)
@Composable
private fun PhoneStepPreview() {
    PayPlanTheme { LoginScreen(state = LoginUiState(phoneInput = "98765 43210"), actions = LoginActions()) }
}

@Preview(showBackground = true)
@Composable
private fun CodeStepPreview() {
    PayPlanTheme {
        LoginScreen(
            state =
                LoginUiState(
                    phone = PhoneNumber.parseIndian("9876543210"),
                    codeInput = "12",
                    error = LoginError.WrongCode(triesLeft = 3),
                ),
            actions = LoginActions(),
            showDevCode = true,
        )
    }
}
