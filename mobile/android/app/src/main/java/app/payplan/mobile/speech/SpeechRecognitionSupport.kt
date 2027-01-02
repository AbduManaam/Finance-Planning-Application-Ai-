package app.payplan.mobile.speech

import android.content.Intent
import android.os.Build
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
        LANGUAGE("language"),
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
            SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED,
            SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE,
            -> ErrorCode.LANGUAGE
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

    fun preferStandard(language: String): Boolean = language != "en"

    fun locale(language: String): Locale =
        when (language.removePrefix("auto-")) {
            "ml" -> Locale.forLanguageTag("ml-IN")
            "hi" -> Locale.forLanguageTag("hi-IN")
            else -> Locale.forLanguageTag("en-IN")
        }

    fun buildIntent(
        language: String,
        preferOffline: Boolean,
    ): Intent =
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
            .putExtra(
                RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                RecognizerIntent.LANGUAGE_MODEL_FREE_FORM,
            )
            .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            .apply {
                // Older recognizers use the phone's speech settings instead of forcing the UI language.
                val isAuto = language == "auto" || language.startsWith("auto-")
                val preferredTag = locale(language).toLanguageTag()
                if (!isAuto || Build.VERSION.SDK_INT >= 34) {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, preferredTag)
                }
                if (Build.VERSION.SDK_INT >= 34 && isAuto) {
                    val supported =
                        arrayListOf(preferredTag, "en-IN", "ml-IN", "hi-IN")
                            .distinct()
                            .let(::ArrayList)
                    putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
                    putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, supported)
                    putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED)
                    putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, supported)
                }
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5)
                if (preferOffline) {
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                }
            }

    fun chooseTranscript(candidates: List<String>, language: String): String? {
        val options = candidates.map { it.trim() }.filter { it.isNotEmpty() }
        val clean = language.removePrefix("auto-")
        if (clean == "ml") {
            return options.firstOrNull { text -> text.any { it in '\u0D00'..'\u0D7F' } }
                ?: options.firstOrNull()
        }
        if (clean == "hi") {
            return options.firstOrNull { text -> text.any { it in '\u0900'..'\u097F' } }
                ?: options.firstOrNull()
        }
        if (language == "auto" || language.startsWith("auto-")) {
            return options.firstOrNull { text ->
                text.any { it in '\u0D00'..'\u0D7F' || it in '\u0900'..'\u097F' }
            } ?: options.firstOrNull()
        }
        return options.firstOrNull()
    }

    fun extractTranscript(bundle: Bundle?, language: String): String? =
        chooseTranscript(bundle?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty(), language)
}
