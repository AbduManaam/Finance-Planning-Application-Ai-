package app.payplan.mobile.scanpay

import android.Manifest
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import android.os.Bundle
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.appcompat.app.AppCompatActivity
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ExperimentalGetImage
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import app.payplan.mobile.R
import com.google.mlkit.vision.barcode.BarcodeScanner
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * On-device QR scanner for Scan & Pay (FR-68, ADR-0010).
 *
 * Uses CameraX + the bundled ML Kit barcode scanner so PayPlan needs zero
 * Play Services dynamic module downloads and asks the OS for the standard
 * [Manifest.permission.CAMERA] permission. Frames stay in memory and are never
 * stored or uploaded; only the raw QR text is returned to [PayPlanScanPayModule].
 */
class QrScannerActivity : AppCompatActivity() {
    private lateinit var previewView: PreviewView
    private lateinit var torchButton: TextView

    private val delivered = AtomicBoolean(false)
    private var analysisExecutor: ExecutorService? = null
    private var scanner: BarcodeScanner? = null
    private var cameraProvider: ProcessCameraProvider? = null
    private var camera: Camera? = null
    private var torchOn = false

    private val pickImageLauncher =
        registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            val uri = result.data?.data
            if (result.resultCode != Activity.RESULT_OK || uri == null) {
                return@registerForActivityResult
            }
            val executor = analysisExecutor ?: return@registerForActivityResult
            QrImageScanner.scanUri(
                context = this,
                uri = uri,
                executor = executor,
                onResult = { value ->
                    if (value != null && delivered.compareAndSet(false, true)) {
                        runOnUiThread { finishWithQr(value) }
                    } else if (!delivered.get()) {
                        runOnUiThread {
                            Toast.makeText(this, R.string.scanpay_no_qr_in_image, Toast.LENGTH_SHORT).show()
                        }
                    }
                },
                onError = {
                    if (!delivered.get()) {
                        runOnUiThread {
                            Toast.makeText(this, R.string.scanpay_image_error, Toast.LENGTH_SHORT).show()
                        }
                    }
                },
            )
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            finishWithError(QrScannerResult.ERROR_PERMISSION)
            return
        }

        WindowCompat.getInsetsController(window, window.decorView).isAppearanceLightStatusBars = false
        setContentView(buildUi())

        analysisExecutor = Executors.newSingleThreadExecutor()
        val options =
            BarcodeScannerOptions
                .Builder()
                .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                .build()
        scanner = BarcodeScanning.getClient(options)
        startCamera()
    }

    private fun buildUi(): View {
        val root =
            FrameLayout(this).apply {
                setBackgroundColor(Color.BLACK)
                layoutParams =
                    ViewGroup.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
            }

        previewView =
            PreviewView(this).apply {
                implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                scaleType = PreviewView.ScaleType.FILL_CENTER
                layoutParams =
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
            }
        root.addView(previewView)

        val overlay =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                layoutParams =
                    FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT,
                    )
            }

        val topBar =
            LinearLayout(this).apply {
                orientation = LinearLayout.HORIZONTAL
                gravity = Gravity.CENTER_VERTICAL
                setBackgroundColor(Color.argb(140, 0, 0, 0))
                setPadding(dp(16), dp(12), dp(16), dp(12))
            }

        val closeButton =
            pillButton(getString(R.string.scanpay_close)).apply {
                setOnClickListener {
                    setResult(Activity.RESULT_CANCELED)
                    finish()
                }
            }

        val titleView =
            TextView(this).apply {
                text = getString(R.string.scanpay_title)
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 17f)
                gravity = Gravity.CENTER
                layoutParams =
                    LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f).apply {
                        marginStart = dp(8)
                        marginEnd = dp(8)
                    }
            }

        torchButton =
            pillButton(getString(R.string.scanpay_flash_on)).apply {
                visibility = View.INVISIBLE
                setOnClickListener { toggleTorch() }
            }

        topBar.addView(closeButton)
        topBar.addView(titleView)
        topBar.addView(torchButton)

        val centerArea =
            FrameLayout(this).apply {
                layoutParams = LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f)
            }

        val reticle =
            View(this).apply {
                val size = dp(240)
                layoutParams = FrameLayout.LayoutParams(size, size, Gravity.CENTER)
                background =
                    GradientDrawable().apply {
                        shape = GradientDrawable.RECTANGLE
                        cornerRadius = dp(20).toFloat()
                        setStroke(dp(3), Color.argb(230, 255, 255, 255))
                        setColor(Color.TRANSPARENT)
                    }
            }
        centerArea.addView(reticle)
        centerArea.addOnLayoutChangeListener { _, left, top, right, bottom, _, _, _, _ ->
            // Keep the guide fully visible between the controls in landscape and split screen.
            val size = minOf(dp(240), right - left, bottom - top)
            if (reticle.layoutParams.width != size) {
                reticle.layoutParams = FrameLayout.LayoutParams(size, size, Gravity.CENTER)
            }
        }

        val bottomBar =
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                gravity = Gravity.CENTER_HORIZONTAL
                setBackgroundColor(Color.argb(140, 0, 0, 0))
                setPadding(dp(24), dp(16), dp(24), dp(24))
            }

        val galleryButton =
            pillButton(getString(R.string.scanpay_gallery)).apply {
                layoutParams =
                    LinearLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                        ViewGroup.LayoutParams.WRAP_CONTENT,
                    ).apply {
                        bottomMargin = dp(12)
                    }
                setOnClickListener { openGalleryPicker() }
            }

        val hintBar =
            TextView(this).apply {
                text = getString(R.string.scanpay_hint)
                setTextColor(Color.WHITE)
                setTextSize(TypedValue.COMPLEX_UNIT_SP, 15f)
                gravity = Gravity.CENTER
            }

        bottomBar.addView(galleryButton)
        bottomBar.addView(hintBar)

        overlay.addView(topBar)
        overlay.addView(centerArea)
        overlay.addView(bottomBar)

        ViewCompat.setOnApplyWindowInsetsListener(overlay) { _, insets ->
            val bars =
                insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout(),
                )
            topBar.setPadding(dp(16) + bars.left, dp(12) + bars.top, dp(16) + bars.right, dp(12))
            bottomBar.setPadding(dp(24) + bars.left, dp(16), dp(24) + bars.right, dp(24) + bars.bottom)
            insets
        }

        root.addView(overlay)
        return root
    }

    private fun pillButton(label: String): TextView =
        TextView(this).apply {
            text = label
            setTextColor(Color.WHITE)
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 14f)
            setPadding(dp(14), dp(8), dp(14), dp(8))
            background =
                GradientDrawable().apply {
                    shape = GradientDrawable.RECTANGLE
                    cornerRadius = dp(18).toFloat()
                    setColor(Color.argb(110, 255, 255, 255))
                }
        }

    private fun startCamera() {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener(
            {
                if (isFinishing || isDestroyed) return@addListener
                try {
                    val provider = future.get()
                    cameraProvider = provider
                    val preview =
                        Preview.Builder().build().also {
                            it.surfaceProvider = previewView.surfaceProvider
                        }
                    val analysis =
                        ImageAnalysis
                            .Builder()
                            .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                            .build()
                    val executor = analysisExecutor
                    if (executor != null) {
                        analysis.setAnalyzer(executor) { imageProxy ->
                            analyzeFrame(imageProxy)
                        }
                    }
                    provider.unbindAll()
                    val bound =
                        provider.bindToLifecycle(
                            this,
                            CameraSelector.DEFAULT_BACK_CAMERA,
                            preview,
                            analysis,
                        )
                    camera = bound
                    if (bound.cameraInfo.hasFlashUnit()) {
                        torchButton.visibility = View.VISIBLE
                    }
                } catch (_: Throwable) {
                    finishWithError(QrScannerResult.ERROR_UNAVAILABLE)
                }
            },
            ContextCompat.getMainExecutor(this),
        )
    }

    @OptIn(ExperimentalGetImage::class)
    private fun analyzeFrame(imageProxy: ImageProxy) {
        if (delivered.get()) {
            imageProxy.close()
            return
        }
        val mediaImage = imageProxy.image
        val activeScanner = scanner
        if (mediaImage == null || activeScanner == null) {
            imageProxy.close()
            return
        }
        val image = InputImage.fromMediaImage(mediaImage, imageProxy.imageInfo.rotationDegrees)
        activeScanner
            .process(image)
            .addOnSuccessListener { barcodes ->
                val value = QrScannerResult.firstQrValue(barcodes.map { it.rawValue })
                if (value != null && delivered.compareAndSet(false, true)) {
                    finishWithQr(value)
                }
            }.addOnCompleteListener {
                imageProxy.close()
            }
    }

    private fun toggleTorch() {
        val bound = camera ?: return
        torchOn = !torchOn
        bound.cameraControl.enableTorch(torchOn)
        torchButton.text =
            getString(if (torchOn) R.string.scanpay_flash_off else R.string.scanpay_flash_on)
    }

    private fun openGalleryPicker() {
        if (delivered.get()) return
        try {
            pickImageLauncher.launch(QrPickerIntent.create(this))
        } catch (_: Throwable) {
            Toast.makeText(this, R.string.scanpay_image_error, Toast.LENGTH_SHORT).show()
        }
    }

    private fun finishWithQr(qr: String) {
        if (isFinishing || isDestroyed) return
        cameraProvider?.unbindAll()
        setResult(
            Activity.RESULT_OK,
            Intent().putExtra(QrScannerResult.EXTRA_QR, qr),
        )
        finish()
    }

    private fun finishWithError(code: String) {
        setResult(
            Activity.RESULT_CANCELED,
            Intent().putExtra(QrScannerResult.EXTRA_ERROR, code),
        )
        finish()
    }

    private fun dp(value: Int): Int =
        TypedValue
            .applyDimension(
                TypedValue.COMPLEX_UNIT_DIP,
                value.toFloat(),
                resources.displayMetrics,
            ).toInt()

    override fun onDestroy() {
        delivered.set(true)
        cameraProvider?.unbindAll()
        camera = null
        scanner?.close()
        scanner = null
        analysisExecutor?.shutdown()
        analysisExecutor = null
        super.onDestroy()
    }
}
