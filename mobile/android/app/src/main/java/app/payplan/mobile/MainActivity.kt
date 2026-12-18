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
    applyPrivacyFlag(this, isPrivacyScreenEnabled(this))
  }

  override fun onResume() {
    super.onResume()
    currentRef = WeakReference(this)
    applyPrivacyFlag(this, isPrivacyScreenEnabled(this))
  }

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate =
      DefaultReactActivityDelegate(this, mainComponentName, fabricEnabled)

  companion object {
    private const val PREFS = "payplan_privacy"
    private const val KEY_HIDE_RECENTS = "hide_in_recents"

    @Volatile
    private var currentRef: WeakReference<Activity>? = null

    fun isPrivacyScreenEnabled(context: Context): Boolean =
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY_HIDE_RECENTS, true)

    fun setPrivacyScreen(context: Context, enabled: Boolean) {
      context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY_HIDE_RECENTS, enabled).apply()
      val act = currentRef?.get() ?: return
      act.runOnUiThread { applyPrivacyFlag(act, enabled) }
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
