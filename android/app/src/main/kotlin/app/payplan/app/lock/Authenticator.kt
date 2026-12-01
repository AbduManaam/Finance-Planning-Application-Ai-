package app.payplan.app.lock

import android.content.Context
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.suspendCancellableCoroutine
import javax.inject.Inject
import kotlin.coroutines.resume

/** Asks the user to prove it is them with the phone's own unlock (FR-3). */
interface Authenticator {
    /** False if the phone has no screen lock (or no way to check it): the app lock cannot be turned on. */
    fun isAvailable(): Boolean

    /** Shows the phone's unlock prompt; true if the user passed it. */
    suspend fun authenticate(
        activity: FragmentActivity,
        title: String,
    ): Boolean
}

/**
 * Fingerprint or face, with the phone's PIN, pattern or password as fallback.
 * `BIOMETRIC_WEAK` is enough: the lock guards the screens, not a key
 * (ADR-0005), and `BIOMETRIC_STRONG | DEVICE_CREDENTIAL` is not supported on
 * Android 9–10, which PayPlan supports.
 */
class BiometricAuthenticator
    @Inject
    constructor(
        @ApplicationContext private val context: Context,
    ) : Authenticator {
        override fun isAvailable(): Boolean =
            BiometricManager.from(context).canAuthenticate(ALLOWED) == BiometricManager.BIOMETRIC_SUCCESS

        override suspend fun authenticate(
            activity: FragmentActivity,
            title: String,
        ): Boolean =
            suspendCancellableCoroutine { cont ->
                val prompt =
                    BiometricPrompt(
                        activity,
                        ContextCompat.getMainExecutor(activity),
                        object : BiometricPrompt.AuthenticationCallback() {
                            override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                                if (cont.isActive) cont.resume(true)
                            }

                            // Cancel, too many tries or no hardware: still locked; the user can try again.
                            override fun onAuthenticationError(
                                errorCode: Int,
                                errString: CharSequence,
                            ) {
                                if (cont.isActive) cont.resume(false)
                            }
                            // onAuthenticationFailed (one wrong finger) is not final: the prompt stays open.
                        },
                    )
                prompt.authenticate(
                    BiometricPrompt.PromptInfo
                        .Builder()
                        .setTitle(title)
                        .setAllowedAuthenticators(ALLOWED)
                        .build(),
                )
                cont.invokeOnCancellation { prompt.cancelAuthentication() }
            }

        private companion object {
            const val ALLOWED = BIOMETRIC_WEAK or DEVICE_CREDENTIAL
        }
    }
