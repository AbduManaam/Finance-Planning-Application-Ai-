package app.payplan.mobile.scanpay

import android.app.Activity

/** Pure result helpers for [QrScannerActivity] and [PayPlanScanPayModule], unit-tested on the JVM. */
internal object QrScannerResult {
    const val EXTRA_QR = "app.payplan.scanpay.QR"
    const val EXTRA_ERROR = "app.payplan.scanpay.ERROR"
    const val ERROR_PERMISSION = "permission_denied"
    const val ERROR_UNAVAILABLE = "unavailable"

    sealed interface Outcome {
        data class Scanned(val value: String) : Outcome

        data object Cancelled : Outcome

        data class Failed(val code: String) : Outcome
    }

    /** Picks the first non-blank QR payload, trimmed only for surrounding whitespace check. */
    fun firstQrValue(candidates: List<String?>): String? =
        candidates.firstOrNull { !it.isNullOrBlank() }

    /** Maps an Android activity result back into what [PayPlanScanPayModule.scanQr] resolves/rejects. */
    fun interpret(
        resultCode: Int,
        qrExtra: String?,
        errorExtra: String?,
    ): Outcome {
        if (resultCode == Activity.RESULT_OK && !qrExtra.isNullOrEmpty()) {
            return Outcome.Scanned(qrExtra)
        }
        return when (errorExtra) {
            ERROR_PERMISSION -> Outcome.Failed(ERROR_PERMISSION)
            ERROR_UNAVAILABLE -> Outcome.Failed(ERROR_UNAVAILABLE)
            else -> Outcome.Cancelled
        }
    }
}
