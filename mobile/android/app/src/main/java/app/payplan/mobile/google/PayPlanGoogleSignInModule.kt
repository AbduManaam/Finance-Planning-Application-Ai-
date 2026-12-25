package app.payplan.mobile.google

import androidx.credentials.Credential
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import app.payplan.mobile.BuildConfig
import app.payplan.mobile.specs.NativePayPlanGoogleSignInSpec
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.WritableMap
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * TurboModule for "Sign in with Google" through Android Credential Manager
 * (FR-1, ADR-0006). Google's own bottom sheet lists the phone's accounts;
 * the result is a Google-signed ID token issued for PayPlan's web client,
 * which the backend verifies before trusting it. The token is handed to
 * JavaScript only; nothing here logs or stores it.
 */
class PayPlanGoogleSignInModule(
    private val context: ReactApplicationContext,
) : NativePayPlanGoogleSignInSpec(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var busy = false

    override fun isPreview(): Boolean = BuildConfig.BUILD_TYPE == "preview"

    override fun signIn(
        serverClientId: String,
        nonce: String,
        promise: Promise,
    ) {
        val option =
            try {
                buildGoogleSignInOption(serverClientId, nonce)
            } catch (_: IllegalArgumentException) {
                promise.resolve(result(STATUS_ERROR, errorType = "invalid_nonce"))
                return
            }
        val activity = context.currentActivity
        if (activity == null || busy) {
            promise.resolve(result(STATUS_BUSY))
            return
        }
        busy = true
        val request =
            GetCredentialRequest
                .Builder()
                .addCredentialOption(option)
                .build()
        scope.launch {
            val answer =
                try {
                    val response = CredentialManager.create(activity).getCredential(activity, request)
                    fromCredential(response.credential)
                } catch (cancelled: GetCredentialCancellationException) {
                    result(STATUS_CANCELLED)
                } catch (none: NoCredentialException) {
                    result(STATUS_NO_ACCOUNT)
                } catch (failed: GetCredentialException) {
                    result(STATUS_ERROR, errorType = failed.type)
                }
            busy = false
            promise.resolve(answer)
        }
    }

    private fun fromCredential(credential: Credential): WritableMap {
        if (credential !is CustomCredential ||
            credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL
        ) {
            return result(STATUS_ERROR, errorType = "unexpected_credential")
        }
        return try {
            val google = GoogleIdTokenCredential.createFrom(credential.data)
            result(STATUS_OK, email = google.id, idToken = google.idToken)
        } catch (parsing: GoogleIdTokenParsingException) {
            result(STATUS_ERROR, errorType = "token_parsing")
        }
    }

    private fun result(
        status: String,
        email: String = "",
        idToken: String = "",
        errorType: String = "",
    ): WritableMap =
        Arguments.createMap().apply {
            putString("status", status)
            putString("email", email)
            putString("idToken", idToken)
            putString("errorType", errorType)
        }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }

    internal companion object {
        const val STATUS_OK = "ok"
        const val STATUS_CANCELLED = "cancelled"
        const val STATUS_NO_ACCOUNT = "no_account"
        const val STATUS_BUSY = "busy"
        const val STATUS_ERROR = "error"

        internal fun validateSignInInputs(
            serverClientId: String,
            nonce: String,
        ): Pair<String, String> {
            val clientId = serverClientId.trim()
            val cleanNonce = nonce.trim()
            require(clientId.isNotBlank()) { "serverClientId must not be blank" }
            require(cleanNonce.isNotBlank()) { "nonce must not be blank" }
            return clientId to cleanNonce
        }

        internal fun buildGoogleSignInOption(
            serverClientId: String,
            nonce: String,
        ): GetSignInWithGoogleOption {
            val (clientId, cleanNonce) = validateSignInInputs(serverClientId, nonce)
            return GetSignInWithGoogleOption
                .Builder(clientId)
                .setNonce(cleanNonce)
                .build()
        }
    }
}
