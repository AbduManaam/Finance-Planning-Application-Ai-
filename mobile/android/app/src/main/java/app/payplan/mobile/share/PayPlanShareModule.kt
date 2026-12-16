package app.payplan.mobile.share

import android.content.ClipData
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import androidx.core.content.FileProvider
import app.payplan.mobile.specs.NativePayPlanShareSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import java.io.File
import java.util.concurrent.Executors

/**
 * TurboModule that shares a month (FR-53 card, M9 report): draws or writes the
 * file into the app's cache, then opens Android's share sheet. The text comes
 * from JS; the card never carries a rupee amount. Nothing is uploaded by the
 * app: the file leaves the phone only through the app the user picks.
 */
class PayPlanShareModule(
    private val context: ReactApplicationContext,
) : NativePayPlanShareSpec(context) {
    private val worker = Executors.newSingleThreadExecutor()

    override fun shareCard(
        cardJson: String,
        chooserTitle: String,
        promise: Promise,
    ) = work(promise) {
        val file = file("payplan-month.png")
        val bitmap = drawCard(CardContent.parse(cardJson))
        file.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        bitmap.recycle()
        open(file, "image/png", chooserTitle)
    }

    override fun sharePdf(
        reportJson: String,
        fileName: String,
        chooserTitle: String,
        promise: Promise,
    ) = work(promise) {
        val file = file(safeName(fileName))
        file.outputStream().use { writeReport(ReportContent.parse(reportJson), it) }
        open(file, "application/pdf", chooserTitle)
    }

    override fun shareWorkbook(
        workbookJson: String,
        fileName: String,
        chooserTitle: String,
        promise: Promise,
    ) = work(promise) {
        val output = file(safeName(fileName, defaultName = "payplan-export.xlsx"))
        try {
            output.outputStream().buffered().use { ExcelWorkbook.write(workbookJson, it) }
            open(output, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", chooserTitle)
        } catch (e: Exception) {
            output.delete()
            throw e
        }
    }

    override fun shareCsv(
        csvText: String,
        fileName: String,
        chooserTitle: String,
        promise: Promise,
    ) = work(promise) {
        val file = file(safeName(fileName, defaultName = "payplan-export.csv"))
        file.writeText("\uFEFF" + csvText, Charsets.UTF_8)
        open(file, "text/csv", chooserTitle)
    }

    override fun invalidate() {
        worker.shutdown()
        super.invalidate()
    }

    /** Drawing and writing happen off the UI thread; any failure resolves false. */
    private fun work(
        promise: Promise,
        job: () -> Unit,
    ) {
        worker.execute {
            try {
                job()
                promise.resolve(true)
            } catch (e: Exception) {
                promise.resolve(false)
            }
        }
    }

    /** A file in the cache's share folder (res/xml/share_paths.xml), replaced each time. */
    private fun file(name: String): File {
        val dir = File(context.cacheDir, "share").apply { mkdirs() }
        return File(dir, name)
    }

    private fun open(
        file: File,
        type: String,
        chooserTitle: String,
    ) {
        val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.share", file)
        val send =
            Intent(Intent.ACTION_SEND).apply {
                this.type = type
                putExtra(Intent.EXTRA_STREAM, uri)
                clipData = ClipData.newRawUri(null, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        val chooser = Intent.createChooser(send, chooserTitle).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(chooser)
    }

    companion object {
        /** Letters, digits, dot, dash and underscore only, so a name can't leave the share folder. */
        internal fun safeName(
            name: String,
            defaultName: String = "payplan-report.pdf",
        ): String {
            val cleaned = name.replace(Regex("[^A-Za-z0-9._-]"), "-").trimStart('.')
            return cleaned.ifEmpty { defaultName }
        }
    }
}
