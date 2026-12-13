package app.payplan.mobile.scanpay

import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.ExecutorService
import kotlin.math.max
import kotlin.math.roundToInt

/**
 * Decodes a user-chosen gallery image on-device and extracts the first QR payload.
 * Scales huge camera photos down so high-megapixel images never trigger OOM.
 */
internal object QrImageScanner {
    const val MAX_EDGE_PX = 2048

    fun scaledTargetSize(
        width: Int,
        height: Int,
        maxEdge: Int = MAX_EDGE_PX,
    ): Pair<Int, Int> {
        if (width <= 0 || height <= 0 || maxEdge <= 0) {
            return max(1, width) to max(1, height)
        }
        val longest = max(width, height)
        if (longest <= maxEdge) {
            return width to height
        }
        val scale = maxEdge.toDouble() / longest.toDouble()
        return max(1, (width * scale).roundToInt()) to max(1, (height * scale).roundToInt())
    }

    fun scanUri(
        context: Context,
        uri: Uri,
        executor: ExecutorService,
        onResult: (String?) -> Unit,
        onError: (Throwable) -> Unit,
    ) {
        executor.execute {
            var decodedBitmap: Bitmap? = null
            try {
                val decoded = decodeForQr(context, uri)
                decodedBitmap = decoded.second
                val options =
                    BarcodeScannerOptions
                        .Builder()
                        .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
                        .build()
                val scanner = BarcodeScanning.getClient(options)
                scanner
                    .process(decoded.first)
                    .addOnSuccessListener { barcodes ->
                        onResult(QrScannerResult.firstQrValue(barcodes.map { it.rawValue }))
                    }.addOnFailureListener { error ->
                        onError(error)
                    }.addOnCompleteListener {
                        scanner.close()
                        decodedBitmap?.recycle()
                    }
            } catch (t: Throwable) {
                decodedBitmap?.recycle()
                onError(t)
            }
        }
    }

    private fun decodeForQr(
        context: Context,
        uri: Uri,
    ): Pair<InputImage, Bitmap?> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val source = ImageDecoder.createSource(context.contentResolver, uri)
            val bitmap =
                ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                    decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    val target = scaledTargetSize(info.size.width, info.size.height)
                    if (target.first != info.size.width || target.second != info.size.height) {
                        decoder.setTargetSize(target.first, target.second)
                    }
                }
            return InputImage.fromBitmap(bitmap, 0) to bitmap
        }
        return InputImage.fromFilePath(context, uri) to null
    }
}
