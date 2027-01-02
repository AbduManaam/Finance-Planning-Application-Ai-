package app.payplan.mobile.receipts

import android.Manifest
import android.app.Activity
import android.content.ClipData
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import app.payplan.mobile.scanpay.QrPickerIntent
import app.payplan.mobile.specs.NativePayPlanReceiptSpec
import com.facebook.react.bridge.BaseActivityEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import org.json.JSONObject
import java.io.File
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

/**
 * TurboModule for Bill & Receipt Photo Storage (FR-106, M13).
 *
 * Captures a photo via the device camera or picks one from the gallery,
 * downscales and JPEG-compresses it on-device into the app-private `receipts/`
 * folder, shares individual receipts through `FileProvider`, and deletes
 * owned files cleanly.
 */
class PayPlanReceiptModule(
    private val context: ReactApplicationContext,
) : NativePayPlanReceiptSpec(context) {
    private var capturing: Pair<Promise, File>? = null
    private var picking: Promise? = null
    private val executor: ExecutorService = Executors.newSingleThreadExecutor()

    private val results =
        object : BaseActivityEventListener() {
            override fun onActivityResult(
                activity: Activity,
                requestCode: Int,
                resultCode: Int,
                data: Intent?,
            ) {
                when (requestCode) {
                    CAPTURE_REQUEST -> {
                        val active = capturing ?: return
                        capturing = null
                        val (promise, tempFile) = active
                        if (resultCode != Activity.RESULT_OK || !tempFile.exists() || tempFile.length() == 0L) {
                            tempFile.delete()
                            promise.resolve("")
                            return
                        }
                        executor.execute {
                            try {
                                val stored = ReceiptImageProcessor.compressUriToReceipt(context, Uri.fromFile(tempFile))
                                promise.resolve(stored.toJson())
                            } catch (t: Throwable) {
                                promise.reject(UNAVAILABLE, t.message ?: "could not save captured receipt", t)
                            } finally {
                                tempFile.delete()
                            }
                        }
                    }

                    PICK_REQUEST, SCAN_REQUEST -> {
                        val promise = picking ?: return
                        picking = null
                        val uri = if (requestCode == SCAN_REQUEST) {
                            runCatching { GmsDocumentScanningResult.fromActivityResultIntent(data)?.pages?.firstOrNull()?.imageUri }.getOrNull()
                        } else data?.data
                        if (resultCode != Activity.RESULT_OK || uri == null) {
                            promise.resolve("")
                            return
                        }
                        executor.execute {
                            try {
                                val stored = ReceiptImageProcessor.compressUriToReceipt(context, uri)
                                promise.resolve(stored.toJson())
                            } catch (t: Throwable) {
                                promise.reject(UNAVAILABLE, t.message ?: "could not save selected receipt", t)
                            }
                        }
                    }
                }
            }
        }

    init {
        context.addActivityEventListener(results)
    }

    override fun capturePhoto(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || capturing != null || picking != null) {
                promise.reject(UNAVAILABLE, "no screen to capture from")
                return@runOnUiThread
            }
            if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                promise.reject(PERMISSION_DENIED, "camera permission not granted")
                return@runOnUiThread
            }
            val tempFile = ReceiptImageProcessor.newTempCaptureFile(context)
            capturing = promise to tempFile
            try {
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.share", tempFile)
                val intent =
                    Intent(MediaStore.ACTION_IMAGE_CAPTURE).apply {
                        putExtra(MediaStore.EXTRA_OUTPUT, uri)
                        addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                activity.startActivityForResult(intent, CAPTURE_REQUEST)
            } catch (t: Throwable) {
                capturing = null
                tempFile.delete()
                promise.reject(UNAVAILABLE, t.message ?: "could not open camera", t)
            }
        }
    }

    override fun scanDocument(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || capturing != null || picking != null) {
                promise.reject(UNAVAILABLE, "scanner busy")
                return@runOnUiThread
            }
            picking = promise
            fun fail() {
                if (picking !== promise) return
                picking = null
                promise.reject(UNAVAILABLE, "scanner unavailable")
            }
            try {
                val options = GmsDocumentScannerOptions.Builder()
                    .setGalleryImportAllowed(true).setPageLimit(1)
                    .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
                    .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL).build()
                GmsDocumentScanning.getClient(options).getStartScanIntent(activity)
                    .addOnSuccessListener { sender ->
                        if (picking !== promise) return@addOnSuccessListener
                        try {
                            activity.startIntentSenderForResult(sender, SCAN_REQUEST, null, 0, 0, 0)
                        } catch (_: Exception) { fail() }
                    }.addOnFailureListener { fail() }.addOnCanceledListener { fail() }
            } catch (_: Exception) { fail() }
        }
    }

    override fun pickPhoto(promise: Promise) {
        UiThreadUtil.runOnUiThread {
            val activity = context.currentActivity
            if (activity == null || capturing != null || picking != null) {
                promise.reject(UNAVAILABLE, "no screen to pick a photo from")
                return@runOnUiThread
            }
            picking = promise
            try {
                activity.startActivityForResult(QrPickerIntent.create(activity), PICK_REQUEST)
            } catch (t: Throwable) {
                picking = null
                promise.reject(UNAVAILABLE, t.message ?: "could not open photo picker", t)
            }
        }
    }

    override fun shareReceipt(
        filePath: String,
        chooserTitle: String,
        promise: Promise,
    ) {
        executor.execute {
            try {
                val root = ReceiptImageProcessor.receiptsDir(context)
                val file = File(filePath)
                if (!ReceiptImageProcessor.isInsideDirectory(root, file) || !file.exists()) {
                    promise.resolve(false)
                    return@execute
                }
                val uri = FileProvider.getUriForFile(context, "${context.packageName}.share", file)
                val send =
                    Intent(Intent.ACTION_SEND).apply {
                        type = "image/jpeg"
                        putExtra(Intent.EXTRA_STREAM, uri)
                        clipData = ClipData.newRawUri(null, uri)
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    }
                val chooser = Intent.createChooser(send, chooserTitle).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                context.startActivity(chooser)
                promise.resolve(true)
            } catch (_: Throwable) {
                promise.resolve(false)
            }
        }
    }

    override fun deleteFile(
        filePath: String,
        promise: Promise,
    ) {
        executor.execute {
            val deleted = ReceiptImageProcessor.deleteIfOwned(ReceiptImageProcessor.receiptsDir(context), filePath)
            promise.resolve(deleted)
        }
    }

    override fun invalidate() {
        context.removeActivityEventListener(results)
        capturing?.let { (promise, file) ->
            file.delete()
            promise.resolve("")
        }
        capturing = null
        picking?.resolve("")
        picking = null
        executor.shutdown()
        super.invalidate()
    }

    private fun StoredReceiptFile.toJson(): String =
        JSONObject()
            .put("filePath", filePath)
            .put("fileSizeBytes", fileSizeBytes)
            .put("width", width)
            .put("height", height)
            .put("draft", draft)
            .toString()

    private companion object {
        const val CAPTURE_REQUEST = 4_800
        const val SCAN_REQUEST = 4_802
        const val PICK_REQUEST = 4_801
        const val PERMISSION_DENIED = "permission_denied"
        const val UNAVAILABLE = "unavailable"
    }
}
