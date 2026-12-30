package app.payplan.mobile.receipts

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.ColorMatrix
import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.util.Log
import app.payplan.mobile.BuildConfig
import com.google.mlkit.common.model.LocalModel
import com.google.mlkit.vision.label.custom.CustomImageLabelerOptions
import com.google.mlkit.vision.text.Text
import com.google.android.gms.tasks.Tasks
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.label.ImageLabeling
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/** Called on the receipt worker. Keep payment payloads and raw OCR out of the bridge. */
internal object ReceiptExtractor {
    private val products = setOf(Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E)

    fun extract(bitmap: Bitmap): JSONObject {
        // Keep ML input independent of the file compressor, including on timeout.
        val edge = maxOf(bitmap.width, bitmap.height)
        val source = if (edge < 1000) {
            val scale = minOf(3f, 1200f / edge)
            Bitmap.createScaledBitmap(bitmap, (bitmap.width * scale).toInt(), (bitmap.height * scale).toInt(), true)
        } else bitmap.copy(Bitmap.Config.ARGB_8888, false)
        val image = InputImage.fromBitmap(source, 0)
        val scanner = runCatching { BarcodeScanning.getClient() }.getOrNull()
        try {
            val task = runCatching { scanner?.process(image) }.getOrNull()
            var words = emptyList<Word>()
            var parsed = ReceiptDraft()
            val ocrReady = runCatching {
                TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS).use { recognizer ->
                    words = extractWords(Tasks.await(recognizer.process(image), 12, TimeUnit.SECONDS))
                    parsed = ReceiptParser.parse(words)
                    if (edge < 1000 && words.size >= 5 && (parsed.items.isEmpty() || parsed.totalPaise == null)) {
                        runCatching {
                            val retry = InputImage.fromBitmap(contrast(bitmap), 0)
                            val second = extractWords(Tasks.await(recognizer.process(retry), 8, TimeUnit.SECONDS))
                            val alternative = ReceiptParser.parse(second)
                            parsed = betterRead(parsed, alternative)
                        }
                    }
                }
            }.isSuccess
            var model = "none"
            var draft = parsed
            if (parsed.kind == "unknown") {
                val specific = runCatching {
                    val local = LocalModel.Builder().setAssetFilePath("efficientnet-lite0.tflite").build()
                    val options = CustomImageLabelerOptions.Builder(local)
                        .setConfidenceThreshold(0.70f).setMaxResultCount(3).build()
                    ImageLabeling.getClient(options).use {
                        val side = minOf(source.width, source.height)
                        val square = Bitmap.createBitmap(source, (source.width - side) / 2, (source.height - side) / 2, side, side)
                        Tasks.await(it.process(InputImage.fromBitmap(square, 0)), 10, TimeUnit.SECONDS)
                    }
                }.getOrNull()
                draft = ReceiptParser.product(specific.orEmpty().map { ReceiptParser.modelLabel(it.index, it.text) to it.confidence })
                model = if (specific == null) "unavailable" else "specific"
                if (draft.kind == "unknown") {
                    val general = runCatching {
                        ImageLabeling.getClient(ImageLabelerOptions.DEFAULT_OPTIONS).use {
                            Tasks.await(it.process(image), 10, TimeUnit.SECONDS)
                        }
                    }.getOrNull()
                    draft = ReceiptParser.product(general.orEmpty().map { it.text to it.confidence })
                    if (draft.kind == "product") model = "general"
                }
            }
            val barcodes = runCatching { task?.let { Tasks.await(it, 5, TimeUnit.SECONDS) } }.getOrNull().orEmpty()
            val product = barcodes.filter { it.format in products }.mapNotNull { it.rawValue }
                .filter { it.matches(Regex("[0-9]{8}|[0-9]{12,13}")) }.distinct().singleOrNull()
            val upi = barcodes.any { it.format == Barcode.FORMAT_QR_CODE && it.rawValue?.startsWith("upi://pay?", true) == true }
            val status = when {
                draft.kind == "product" -> "product"
                !ocrReady -> "ocrUnavailable"
                draft.kind == "receipt" && draft.totalPaise != null && draft.merchant != null -> "receipt"
                draft.kind == "receipt" && (draft.merchant != null || draft.totalPaise != null ||
                    draft.date != null || draft.items.isNotEmpty() || draft.taxes.isNotEmpty()) -> "partial"
                model == "unavailable" -> "labelUnavailable"
                words.isEmpty() -> "noText"
                else -> "unstructured"
            }
            if (BuildConfig.DEBUG) {
                // Fixed statuses and counts only. Never log text, amounts, labels, codes or paths.
                Log.d("ReceiptScan", "status=$status model=$model words=" + words.size +
                    " items=" + draft.items.size + " taxes=" + draft.taxes.size + " conflict=" + draft.mismatch)
            }
            return draft.json().put("status", status).put("barcode", product ?: JSONObject.NULL).put("upiDetected", upi)
        } finally {
            scanner?.close()
        }
    }

    private fun contrast(bitmap: Bitmap): Bitmap {
        val scale = minOf(5f, 2000f / maxOf(bitmap.width, bitmap.height))
        val result = Bitmap.createBitmap((bitmap.width * scale).toInt(), (bitmap.height * scale).toInt(), Bitmap.Config.ARGB_8888)
        val transform = ColorMatrix().apply {
            setSaturation(0f)
            postConcat(ColorMatrix(floatArrayOf(
                1.7f, 0f, 0f, 0f, -90f,
                0f, 1.7f, 0f, 0f, -90f,
                0f, 0f, 1.7f, 0f, -90f,
                0f, 0f, 0f, 1f, 0f,
            )))
        }
        val paint = Paint(Paint.FILTER_BITMAP_FLAG).apply { colorFilter = ColorMatrixColorFilter(transform) }
        Canvas(result).apply {
            scale(scale, scale)
            drawBitmap(bitmap, 0f, 0f, paint)
        }
        return result
    }

    // Keep rows from a single read to avoid duplicate purchases across passes.
    internal fun betterRead(first: ReceiptDraft, second: ReceiptDraft): ReceiptDraft {
        if (second.kind != "receipt") return first
        if (first.kind != "receipt") return second
        fun score(draft: ReceiptDraft) = (if (draft.totalPaise != null) 100 else 0) +
            draft.items.size.coerceAtMost(20) + draft.taxes.size + (if (draft.merchant != null) 1 else 0)
        val best = if (score(second) > score(first)) second else first
        val conflict = first.totalPaise != null && second.totalPaise != null && first.totalPaise != second.totalPaise
        return best.copy(
            merchant = best.merchant ?: first.merchant ?: second.merchant,
            title = best.title ?: first.title ?: second.title,
            date = listOfNotNull(first.date, second.date).distinct().singleOrNull(),
            mismatch = best.mismatch || conflict,
            totalPaise = best.totalPaise?.takeUnless { conflict },
        )
    }

    private fun extractWords(text: Text?): List<Word> = text?.textBlocks.orEmpty().flatMap { block ->
        block.lines.flatMap { line ->
            val elements = line.elements.mapNotNull { element ->
                val box = element.boundingBox ?: return@mapNotNull null
                // Keep a placeholder so a damaged subtotal can never become a total.
                val value = if (element.confidence > 0f && element.confidence < 0.70f) "�" else element.text
                Word(value, box.left, box.centerY(), box.height())
            }
            if (elements.isNotEmpty()) elements else listOfNotNull(line.boundingBox?.let {
                Word(line.text, it.left, it.centerY(), it.height())
            })
        }
    }

    private fun List<ReceiptLine>.json() = JSONArray(map {
        JSONObject().put("name", it.name).put("quantity", it.quantity ?: JSONObject.NULL)
            .put("unitPricePaise", it.unitPricePaise ?: JSONObject.NULL).put("totalPricePaise", it.totalPricePaise)
    })

    private fun ReceiptDraft.json() = JSONObject().put("version", 1).put("kind", kind)
        .put("title", title ?: JSONObject.NULL).put("category", category ?: JSONObject.NULL)
        .put("merchant", merchant ?: JSONObject.NULL).put("date", date ?: JSONObject.NULL)
        .put("items", items.json()).put("taxes", taxes.json())
        .put("totalPaise", totalPaise ?: JSONObject.NULL).put("mismatch", mismatch)
}
