package app.payplan.mobile

import android.app.Activity
import android.content.Context
import android.os.Bundle
import android.view.WindowManager
import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate
import java.lang.ref.WeakReference

class MainActivity : ReactActivity() {

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "PayPlan"

  /**
   * react-native-screens restores its own fragments; letting Android restore
   * them too crashes after the process is killed in the background.
   */
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
    currentRef = WeakReference(this)
    applyPrivacyFlag(this, isAppLockPrivacyEnabled(this))
  }

  override fun onResume() {
    super.onResume()
    currentRef = WeakReference(this)
    applyPrivacyFlag(this, isAppLockPrivacyEnabled(this))
  }

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  companion object {
    private const val PREFS = "payplan_privacy"
    private const val KEY_APP_LOCK_SECURE = "app_lock_flag_secure"

    @Volatile
    private var currentRef: WeakReference<Activity>? = null

    fun isAppLockPrivacyEnabled(context: Context): Boolean =
      readAppLockPrivacy(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE))

    fun setAppLockPrivacy(context: Context, enabled: Boolean) {
      writeAppLockPrivacy(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE), enabled)
      val act = currentRef?.get() ?: return
      act.runOnUiThread { applyPrivacyFlag(act, enabled) }
    }

    internal fun readAppLockPrivacy(prefs: android.content.SharedPreferences): Boolean =
      prefs.getBoolean(KEY_APP_LOCK_SECURE, false)

    internal fun writeAppLockPrivacy(
      prefs: android.content.SharedPreferences,
      enabled: Boolean,
    ) {
      prefs.edit().putBoolean(KEY_APP_LOCK_SECURE, enabled).apply()
    }

    private fun applyPrivacyFlag(activity: Activity, enabled: Boolean) {
      if (enabled) {
        activity.window?.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
      } else {
        activity.window?.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
      }
    }
  }
}
