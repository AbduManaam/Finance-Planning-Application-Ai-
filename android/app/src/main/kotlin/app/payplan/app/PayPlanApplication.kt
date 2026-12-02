package app.payplan.app

import android.app.Application
import app.payplan.app.lock.AppLock
import dagger.hilt.android.HiltAndroidApp
import javax.inject.Inject

@HiltAndroidApp
class PayPlanApplication : Application() {
    @Inject lateinit var appLock: AppLock

    override fun onCreate() {
        super.onCreate()
        appLock.install()
    }
}
