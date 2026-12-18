package app.payplan.mobile.lock

import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import app.payplan.mobile.MainActivity
import app.payplan.mobile.specs.NativePayPlanLockSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.launch

/**
 * TurboModule for the app lock (FR-3, ADR-0007): the phone's own unlock
 * (fingerprint, face, PIN, pattern or password) and the process-wide lock
 * state from [AppLock]. `BIOMETRIC_WEAK` is enough: the lock guards the
 * screens, not a key (ADR-0005), and `BIOMETRIC_STRONG | DEVICE_CREDENTIAL`
 * is not supported on Android 9–10.
 */
class PayPlanLockModule(
    private val context: ReactApplicationContext,
) : NativePayPlanLockSpec(context) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    init {
        // StateFlow replays its current value; JavaScript reads that with isLocked().
        scope.launch { AppLock.locked.drop(1).collect(::emitOnLockChanged) }
    }

    override fun isAvailable(): Boolean =
        BiometricManager.from(context).canAuthenticate(ALLOWED) == BiometricManager.BIOMETRIC_SUCCESS

    override fun isLocked(): Boolean = AppLock.locked.value

    override fun isPrivacyScreenEnabled(): Boolean = MainActivity.isPrivacyScreenEnabled(context)

    override fun setPrivacyScreen(enabled: Boolean) {
        MainActivity.setPrivacyScreen(context, enabled)
    }

    override fun getThemeMode(): String =
        context
            .getSharedPreferences(PREFS_APPEARANCE, android.content.Context.MODE_PRIVATE)
            .getString(KEY_THEME_MODE, "system") ?: "system"

    override fun setThemeMode(mode: String) {
        val clean = when (mode) {
            "light", "dark" -> mode
            else -> "system"
        }
        context
            .getSharedPreferences(PREFS_APPEARANCE, android.content.Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_THEME_MODE, clean)
            .apply()
    }

    override fun authenticate(
        title: String,
        promise: Promise,
    ) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity as? FragmentActivity
            if (activity == null) {
                promise.resolve(false)
                return@runOnUiThread
            }
            BiometricPrompt(
                activity,
                ContextCompat.getMainExecutor(activity),
                object : BiometricPrompt.AuthenticationCallback() {
                    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                        AppLock.unlock()
                        promise.resolve(true)
                    }

                    // Cancel, too many tries or no hardware: still locked; the user can try again.
                    override fun onAuthenticationError(
                        errorCode: Int,
                        errString: CharSequence,
                    ) = promise.resolve(false)
                    // onAuthenticationFailed (one wrong finger) is not final: the prompt stays open.
                },
            ).authenticate(
                BiometricPrompt.PromptInfo
                    .Builder()
                    .setTitle(title)
                    .setAllowedAuthenticators(ALLOWED)
                    .build(),
            )
        }
    }

    override fun invalidate() {
        scope.cancel()
        super.invalidate()
    }

    private companion object {
        const val ALLOWED = BIOMETRIC_WEAK or DEVICE_CREDENTIAL
        const val PREFS_APPEARANCE = "payplan_appearance"
        const val KEY_THEME_MODE = "theme_mode"
    }
}
