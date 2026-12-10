package app.payplan.mobile.accounts

import android.accounts.AccountManager
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import app.payplan.mobile.specs.NativePayPlanAccountsSpec
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext

/**
 * TurboModule for Android's own account chooser (FR-1, demo builds). The
 * system screen lists the phone's Google accounts; only the picked address
 * comes back. No permission is needed: the chooser grants access to the one
 * account the user picks. Real Google Sign-In (an ID token checked by the
 * backend, ADR-0006) replaces this when the backend is wired.
 */
class PayPlanAccountsModule(
    private val context: ReactApplicationContext,
) : NativePayPlanAccountsSpec(context),
    ActivityEventListener {
    private var pending: Promise? = null

    init {
        context.addActivityEventListener(this)
    }

    override fun chooseGoogleAccount(promise: Promise) {
        val activity = context.currentActivity
        if (activity == null || pending != null) {
            promise.resolve("")
            return
        }
        val intent =
            AccountManager.newChooseAccountIntent(
                null,
                null,
                arrayOf(GOOGLE),
                null,
                null,
                null,
                null,
            )
        pending = promise
        try {
            activity.startActivityForResult(intent, REQUEST)
        } catch (notFound: ActivityNotFoundException) {
            pending = null
            promise.resolve("")
        }
    }

    override fun onActivityResult(
        activity: Activity,
        requestCode: Int,
        resultCode: Int,
        data: Intent?,
    ) {
        if (requestCode != REQUEST) return
        val promise = pending ?: return
        pending = null
        val name =
            if (resultCode == Activity.RESULT_OK) data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME) else null
        promise.resolve(name ?: "")
    }

    override fun onNewIntent(intent: Intent) = Unit

    override fun invalidate() {
        context.removeActivityEventListener(this)
        pending?.resolve("")
        pending = null
        super.invalidate()
    }

    private companion object {
        const val GOOGLE = "com.google"
        const val REQUEST = 4127
    }
}
