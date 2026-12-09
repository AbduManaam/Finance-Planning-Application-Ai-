package app.payplan.app.ui.login

import android.content.Context
import android.content.MutableContextWrapper
import androidx.credentials.Credential
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import app.payplan.app.BuildConfig
import app.payplan.core.data.auth.AuthUnavailable
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException

/** Explicit button flow: no automatic sign-in and no phone-number requirement. */
internal suspend fun googleToken(
    context: Context,
    nonce: String,
): String? {
    if (BuildConfig.PAYPLAN_GOOGLE_CLIENT_ID.isBlank()) throw AuthUnavailable("Google sign-in is not configured")
    try {
        val option = GetSignInWithGoogleOption.Builder(BuildConfig.PAYPLAN_GOOGLE_CLIENT_ID).setNonce(nonce).build()
        val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
        val credential =
            CredentialManager
                .create(context)
                .getCredential(MutableContextWrapper(context), request)
                .credential
        return googleCredentialToken(credential)
    } catch (_: GetCredentialCancellationException) {
        return null
    } catch (_: GetCredentialException) {
        throw AuthUnavailable("Google sign-in unavailable")
    }
}

private fun googleCredentialToken(credential: Credential): String {
    if (credential !is CustomCredential || credential.type != GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
        throw AuthUnavailable("Unsupported Google credential")
    }
    return try {
        GoogleIdTokenCredential.createFrom(credential.data).idToken
    } catch (_: GoogleIdTokenParsingException) {
        throw AuthUnavailable("Invalid Google credential")
    }
}
