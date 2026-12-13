package app.payplan.mobile.speech

import android.content.Intent
import android.os.Bundle
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import java.util.Locale

/** Pure decision and error-mapping helpers for [PayPlanSpeechModule], tested on the JVM. */
internal object SpeechRecognitionSupport {
    enum class Mode {
        ON_DEVICE,
        STANDARD,
    }

    enum class ErrorCode(val jsCode: String) {
        PERMISSION_DENIED("permission_denied"),
        NO_SPEECH("no_speech"),
        NETWORK("network"),
        UNAVAILABLE("unavailable"),
    }

    fun mapError(androidError: Int): ErrorCode =
        when (androidError) {
            SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS -> ErrorCode.PERMISSION_DENIED
            SpeechRecognizer.ERROR_NO_MATCH,
            SpeechRecognizer.ERROR_SPEECH_TIMEOUT,
            -> ErrorCode.NO_SPEECH
            SpeechRecognizer.ERROR_NETWORK,
            SpeechRecognizer.ERROR_NETWORK_TIMEOUT,
            -> ErrorCode.NETWORK
            else -> ErrorCode.UNAVAILABLE
        }

    /**
     * Falls back once from on-device-only to the phone's standard Android speech
     * service when an offline model/device capability failure prevents starting
     * recognition (e.g. missing offline pack), provided permission wasn't denied
     * and the user didn't already receive partial speech.
     */
    fun shouldFallbackToStandard(
        mode: Mode,
        androidError: Int,
        hasPartialOrSpeech: Boolean,
        standardAvailable: Boolean,
    ): Boolean {
        if (mode != Mode.ON_DEVICE || !standardAvailable || hasPartialOrSpeech) {
            return false
        }
        val mapped = mapError(androidError)
        return mapped != ErrorCode.PERMISSION_DENIED && mapped != ErrorCode.NO_SPEECH
    }

    fun locale(language: String): Locale =
        Locale.forLanguageTag(if (language == "ml") "ml-IN" else "en-IN")

    fun buildIntent(
        language: String,
        preferOffline: Boolean,
    ): Intent =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
            ).putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale(language).toLanguageTag())
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .apply {
                if (preferOffline) {
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                }
            }

    fun extractTranscript(bundle: Bundle?): String? =
        bundle
            ?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
            ?.firstOrNull()
            ?.trim()
            ?.takeIf { it.isNotEmpty() }
}
