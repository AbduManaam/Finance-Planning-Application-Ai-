package app.payplan.mobile

import android.app.Application
import app.payplan.mobile.lock.AppLock
import com.facebook.react.PackageList
import com.facebook.react.ReactApplication
import com.facebook.react.ReactHost
import com.facebook.react.common.assets.ReactFontManager
import com.facebook.react.ReactNativeApplicationEntryPoint.loadReactNative
import com.facebook.react.defaults.DefaultReactHost.getDefaultReactHost

class MainApplication : Application(), ReactApplication {

  override val reactHost: ReactHost by lazy {
    getDefaultReactHost(
      context = applicationContext,
      packageList =
        PackageList(this).packages.apply {
          // App-local native modules (not autolinked).
          add(PayPlanPackage())
        },
    )
  }

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    // The fonts a user can pick (Settings, onboarding). Registered as families
    // so fontWeight picks the matching file; names match src/ui/theme/fonts.ts.
    val fonts = ReactFontManager.getInstance()
    fonts.addCustomFont(this, "Inter", R.font.inter)
    fonts.addCustomFont(this, "PlusJakartaSans", R.font.jakarta)
    fonts.addCustomFont(this, "SourceSerif4", R.font.serif)
    AppLock.install()
  }
}
