package app.payplan.mobile.scanpay

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import app.payplan.mobile.specs.NativePayPlanScanPaySpec
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

/**
 * TurboModule for Scan & Pay (FR-68, FR-69, ADR-0010).
 *
 * The QR is read by Google's code scanner, which runs inside Google Play
 * services: PayPlan asks for no camera permission and gets back only the QR
 * text. The payment happens only in the user's own UPI app, opened with the
 * standard UPI intent; PayPlan never sees the PIN, never moves money and
 * stores nothing the UPI app returns except whether it said it succeeded.
 */
class PayPlanScanPayModule(
    private val context: ReactApplicationContext,
) : NativePayPlanScanPaySpec(context) {
    /** The hand-off waiting for the UPI app to come back. */
    private var paying: Promise? = null

    private val results =
        object : BaseActivityEventListener() {
            override fun onActivityResult(
                activity: Activity,
                requestCode: Int,
                resultCode: Int,
                data: Intent?,
            ) {
                if (requestCode != PAY_REQUEST) return
                val promise = paying ?: return
                paying = null
                // Back without paying usually returns no data: "unknown", and the user is asked.
                promise.resolve(UpiHandOff.status(data?.getStringExtra("response")))
            }
        }

    init {
        context.addActivityEventListener(results)
    }

    override fun scanQr(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null) {
                promise.reject(UNAVAILABLE, "no screen to scan from")
                return@runOnUiThread
            }
            val options =
                GmsBarcodeScannerOptions
                    .Builder()
                    .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                    .enableAutoZoom()
                    .build()
            GmsBarcodeScanning
                .getClient(activity, options)
                .startScan()
                .addOnSuccessListener { promise.resolve(it.rawValue.orEmpty()) }
                .addOnCanceledListener { promise.resolve("") }
                // No Play services, or its scanner module is still downloading.
                .addOnFailureListener { promise.reject(UNAVAILABLE, "the code scanner is not available") }
        }
    }

    override fun hasUpiApp(promise: Promise) {
        val probe = Intent(Intent.ACTION_VIEW, Uri.parse(PROBE))
        promise.resolve(context.packageManager.queryIntentActivities(probe, 0).isNotEmpty())
    }

    override fun payWithUpiApp(
        uri: String,
        chooserTitle: String,
        promise: Promise,
    ) {
        if (!UpiHandOff.isPayLink(uri)) {
            promise.reject(BAD_LINK, "not a UPI payment link")
            return
        }
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || paying != null) {
                promise.reject(UNAVAILABLE, "a payment is already open")
                return@runOnUiThread
            }
            val pay = Intent(Intent.ACTION_VIEW, Uri.parse(uri))
            if (context.packageManager.queryIntentActivities(pay, 0).isEmpty()) {
                promise.resolve(UpiHandOff.STATUS_NO_APP)
                return@runOnUiThread
            }
            paying = promise
            try {
                // The chooser lets the user pick their UPI app; it forwards the app's result.
                activity.startActivityForResult(Intent.createChooser(pay, chooserTitle), PAY_REQUEST)
            } catch (e: ActivityNotFoundException) {
                paying = null
                promise.resolve(UpiHandOff.STATUS_NO_APP)
            }
        }
    }

    override fun invalidate() {
        context.removeActivityEventListener(results)
        paying?.resolve(UpiHandOff.STATUS_UNKNOWN)
        paying = null
        super.invalidate()
    }

    private companion object {
        const val PAY_REQUEST = 4_701
        const val PROBE = "upi://pay"
        const val UNAVAILABLE = "unavailable"
        const val BAD_LINK = "bad_link"
    }
}
