package app.payplan.mobile.receipts

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import androidx.core.graphics.scale
import app.payplan.core.data.receipts.NewReceipt
import java.io.File
import java.io.IOException
import java.util.UUID
import kotlin.math.max
import kotlin.math.roundToInt

/** Metadata returned after compressing a bill or receipt photo on-device (FR-106, M13). */
internal data class StoredReceiptFile(
    val filePath: String,
    val fileSizeBytes: Long,
    val width: Int,
    val height: Int,
    val draft: org.json.JSONObject? = null,
)

internal object ReceiptImageProcessor {
    const val MAX_EDGE_PX = 1600
    const val JPEG_QUALITY = 80

    fun scaledSize(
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

    /** Path-traversal guard: only files strictly inside [rootDir] may be read, shared or deleted. */
    fun isInsideDirectory(
        rootDir: File,
        candidate: File,
    ): Boolean {
        val rootPath = rootDir.canonicalPath
        val filePath = candidate.canonicalPath
        return filePath.startsWith(rootPath + File.separator)
    }

    fun deleteIfOwned(
        rootDir: File,
        filePath: String,
    ): Boolean {
        if (filePath.isBlank()) return false
        val file = File(filePath)
        if (!isInsideDirectory(rootDir, file)) return false
        return if (file.exists()) file.delete() else false
    }

    fun receiptsDir(context: Context): File = File(context.filesDir, "receipts").apply { mkdirs() }

    fun newTempCaptureFile(context: Context): File {
        val captureDir = File(context.cacheDir, "receipt_capture").apply { mkdirs() }
        return File(captureDir, "capture-${UUID.randomUUID()}.jpg")
    }

    fun compressUriToReceipt(
        context: Context,
        uri: Uri,
        destDir: File = receiptsDir(context),
    ): StoredReceiptFile {
        destDir.mkdirs()
        var bitmap = decodeScaledBitmap(context, uri)
        val draft = try { ReceiptExtractor.extract(bitmap) } catch (_: Exception) { null }
        val out = File(destDir, "receipt-${UUID.randomUUID()}.jpg")
        var saved = false
        try {
            while (true) {
                for (quality in listOf(JPEG_QUALITY, 68, 55)) {
                    out.outputStream().use { stream ->
                        if (!bitmap.compress(Bitmap.CompressFormat.JPEG, quality, stream)) {
                            throw IOException("could not compress receipt photo")
                        }
                    }
                    val size = out.length()
                    if (size in 1L..NewReceipt.MAX_BYTES) {
                        saved = true
                        return StoredReceiptFile(out.absolutePath, size, bitmap.width, bitmap.height, draft)
                    }
                }
                val edge = max(bitmap.width, bitmap.height)
                if (edge <= 480) throw IOException("receipt exceeds size limit")
                val (w, h) = scaledSize(bitmap.width, bitmap.height, max(480, edge * 3 / 4))
                val smaller = bitmap.scale(w, h, filter = true)
                bitmap.recycle()
                bitmap = smaller
            }
        } finally {
            bitmap.recycle()
            if (!saved) out.delete()
        }
    }

    private fun decodeScaledBitmap(
        context: Context,
        uri: Uri,
    ): Bitmap {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val source = ImageDecoder.createSource(context.contentResolver, uri)
            return ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
                decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                val target = scaledSize(info.size.width, info.size.height)
                if (target.first != info.size.width || target.second != info.size.height) {
                    decoder.setTargetSize(target.first, target.second)
                }
            }
        }
        val resolver = context.contentResolver
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
        val target = scaledSize(bounds.outWidth, bounds.outHeight)
        var sample = 1
        while (bounds.outWidth / sample > target.first * 2 || bounds.outHeight / sample > target.second * 2) {
            sample *= 2
        }
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        val sampled =
            resolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, opts) }
                ?: throw IOException("could not read selected image")
        if (sampled.width <= MAX_EDGE_PX && sampled.height <= MAX_EDGE_PX) {
            return sampled
        }
        val exact = scaledSize(sampled.width, sampled.height)
        val scaled = sampled.scale(exact.first, exact.second, filter = true)
        if (scaled !== sampled) sampled.recycle()
        return scaled
    }
}
