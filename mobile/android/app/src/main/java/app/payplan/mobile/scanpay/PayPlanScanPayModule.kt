package app.payplan.mobile.scanpay

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import app.payplan.mobile.specs.NativePayPlanScanPaySpec
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * TurboModule for Scan & Pay (FR-68, FR-69, ADR-0010).
 *
 * The QR is read on-device by [QrScannerActivity] (CameraX + bundled ML Kit)
 * after standard OS camera permission, or decoded from a gallery image via
 * Android's permission-free picker, returning only the QR text. The payment
 * happens only in the user's own UPI app, opened with the standard UPI intent;
 * PayPlan never sees the PIN, never moves money and stores nothing the UPI app
 * returns except whether it said it succeeded.
 */
class PayPlanScanPayModule(
    private val context: ReactApplicationContext,
) : NativePayPlanScanPaySpec(context) {
    /** The active QR scanner waiting to finish. */
    private var scanning: Promise? = null

    /** The active gallery image picker waiting to finish. */
    private var pickingImage: Promise? = null

    /** The hand-off waiting for the UPI app to come back. */
    private var paying: Promise? = null

    private val imageExecutor: ExecutorService = Executors.newSingleThreadExecutor()

    private val results =
        object : BaseActivityEventListener() {
            override fun onActivityResult(
                activity: Activity,
                requestCode: Int,
                resultCode: Int,
                data: Intent?,
            ) {
                when (requestCode) {
                    SCAN_REQUEST -> {
                        val promise = scanning ?: return
                        scanning = null
                        val outcome =
                            QrScannerResult.interpret(
                                resultCode,
                                data?.getStringExtra(QrScannerResult.EXTRA_QR),
                                data?.getStringExtra(QrScannerResult.EXTRA_ERROR),
                            )
                        when (outcome) {
                            is QrScannerResult.Outcome.Scanned -> promise.resolve(outcome.value)
                            QrScannerResult.Outcome.Cancelled -> promise.resolve("")
                            is QrScannerResult.Outcome.Failed -> {
                                val code =
                                    if (outcome.code == QrScannerResult.ERROR_PERMISSION) {
                                        PERMISSION_DENIED
                                    } else {
                                        UNAVAILABLE
                                    }
                                promise.reject(code, "the camera scanner could not open")
                            }
                        }
                    }

                    PICK_IMAGE_REQUEST -> {
                        val promise = pickingImage ?: return
                        pickingImage = null
                        val uri = data?.data
                        if (resultCode != Activity.RESULT_OK || uri == null) {
                            promise.resolve("")
                            return
                        }
                        QrImageScanner.scanUri(
                            context = context,
                            uri = uri,
                            executor = imageExecutor,
                            onResult = { value ->
                                if (value != null) {
                                    promise.resolve(value)
                                } else {
                                    promise.reject(NO_QR, "no QR code found in image")
                                }
                            },
                            onError = { t ->
                                promise.reject(UNAVAILABLE, t.message ?: "could not read that image", t)
                            },
                        )
                    }

                    PAY_REQUEST -> {
                        val promise = paying ?: return
                        paying = null
                        // Back without paying usually returns no data: "unknown", and the user is asked.
                        promise.resolve(UpiHandOff.status(data?.getStringExtra("response")))
                    }
                }
            }
        }

    init {
        context.addActivityEventListener(results)
    }

    override fun scanQr(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || scanning != null) {
                promise.reject(UNAVAILABLE, "no screen to scan from")
                return@runOnUiThread
            }
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                promise.reject(PERMISSION_DENIED, "camera permission not granted")
                return@runOnUiThread
            }
            scanning = promise
            try {
                activity.startActivityForResult(Intent(activity, QrScannerActivity::class.java), SCAN_REQUEST)
            } catch (t: Throwable) {
                scanning = null
                promise.reject(UNAVAILABLE, t.message ?: "the camera scanner could not open", t)
            }
        }
    }

    override fun scanQrFromGallery(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || scanning != null || pickingImage != null) {
                promise.reject(UNAVAILABLE, "no screen to pick an image from")
                return@runOnUiThread
            }
            pickingImage = promise
            try {
                activity.startActivityForResult(QrPickerIntent.create(activity), PICK_IMAGE_REQUEST)
            } catch (t: Throwable) {
                pickingImage = null
                promise.reject(UNAVAILABLE, t.message ?: "could not open the photo picker", t)
            }
        }
    }

    override fun hasUpiApp(promise: Promise) {
        val probe =
            Intent(Intent.ACTION_VIEW, PROBE.toUri()).apply {
                addCategory(Intent.CATEGORY_DEFAULT)
                addCategory(Intent.CATEGORY_BROWSABLE)
            }
        val pm = context.packageManager
        val found =
            pm.queryIntentActivities(probe, PackageManager.MATCH_DEFAULT_ONLY).isNotEmpty() ||
                pm.queryIntentActivities(probe, 0).isNotEmpty()
        promise.resolve(found)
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
            if (activity == null) {
                promise.reject(UNAVAILABLE, "no screen available for UPI handoff")
                return@runOnUiThread
            }
            // Clear any orphaned promise if Android destroyed/backgrounded the chooser without a callback.
            paying?.resolve(UpiHandOff.STATUS_UNKNOWN)
            paying = null

            val pay =
                Intent(Intent.ACTION_VIEW, uri.toUri()).apply {
                    addCategory(Intent.CATEGORY_DEFAULT)
                    addCategory(Intent.CATEGORY_BROWSABLE)
                }
            val pm = context.packageManager
            val matches =
                pm.queryIntentActivities(pay, PackageManager.MATCH_DEFAULT_ONLY).ifEmpty {
                    pm.queryIntentActivities(pay, 0)
                }
            if (matches.isEmpty()) {
                promise.resolve(UpiHandOff.STATUS_NO_APP)
                return@runOnUiThread
            }
            paying = promise
            try {
                val launch =
                    if (matches.size == 1) {
                        val pkg = matches[0].activityInfo?.packageName
                        if (!pkg.isNullOrBlank()) Intent(pay).setPackage(pkg) else pay
                    } else {
                        Intent.createChooser(pay, chooserTitle)
                    }
                activity.startActivityForResult(launch, PAY_REQUEST)
            } catch (_: ActivityNotFoundException) {
                try {
                    activity.startActivityForResult(pay, PAY_REQUEST)
                } catch (_: ActivityNotFoundException) {
                    paying = null
                    promise.resolve(UpiHandOff.STATUS_NO_APP)
                }
            } catch (t: Throwable) {
                paying = null
                promise.reject(UNAVAILABLE, t.message ?: "could not open a UPI app", t)
            }
        }
    }

    override fun copyText(text: String) {
        UiThreadUtil.runOnUiThread {
            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager ?: return@runOnUiThread
            cm.setPrimaryClip(ClipData.newPlainText("UPI ID", text))
        }
    }

    override fun invalidate() {
        context.removeActivityEventListener(results)
        scanning?.resolve("")
        scanning = null
        pickingImage?.resolve("")
        pickingImage = null
        paying?.resolve(UpiHandOff.STATUS_UNKNOWN)
        paying = null
        imageExecutor.shutdown()
        super.invalidate()
    }

    private companion object {
        const val SCAN_REQUEST = 4_700
        const val PAY_REQUEST = 4_701
        const val PICK_IMAGE_REQUEST = 4_702
        const val PROBE = "upi://pay"
        const val PERMISSION_DENIED = "permission_denied"
        const val NO_QR = "no_qr"
        const val UNAVAILABLE = "unavailable"
        const val BAD_LINK = "bad_link"
    }
}
