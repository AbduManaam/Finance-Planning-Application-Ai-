package app.payplan.mobile.speech

import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import app.payplan.mobile.specs.NativePayPlanSpeechSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil

/**
 * TurboModule for the assistant's voice and spoken spend entry (FR-26, FR-59):
 * streams partial transcripts via [emitOnPartial], prefers the on-device
 * recogniser on Android 12+ with fallback to Android's standard speech
 * service when an offline pack is unavailable, and maps errors cleanly.
 */
class PayPlanSpeechModule(
    private val context: ReactApplicationContext,
) : NativePayPlanSpeechSpec(context) {
    private var recognizer: SpeechRecognizer? = null
    private var activeStopAction: (() -> Unit)? = null
    private var activeCancelAction: (() -> Unit)? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var pending: Pair<String, String>? = null

    private fun onDeviceAvailable(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

    private fun standardAvailable(): Boolean =
        SpeechRecognizer.isRecognitionAvailable(context)

    override fun canListen(): Boolean = onDeviceAvailable() || standardAvailable()

    override fun listen(
        language: String,
        promise: Promise,
    ) {
        UiThreadUtil.runOnUiThread {
            activeCancelAction?.invoke()
            val startMode =
                when {
                    SpeechRecognitionSupport.preferStandard(language) && standardAvailable() ->
                        SpeechRecognitionSupport.Mode.STANDARD
                    onDeviceAvailable() -> SpeechRecognitionSupport.Mode.ON_DEVICE
                    standardAvailable() -> SpeechRecognitionSupport.Mode.STANDARD
                    else -> {
                        promise.reject(
                            SpeechRecognitionSupport.ErrorCode.UNAVAILABLE.jsCode,
                            "speech recognition is not available",
                        )
                        return@runOnUiThread
                    }
                }
            startSession(language, startMode, promise)
        }
    }

    private fun startSession(
        language: String,
        mode: SpeechRecognitionSupport.Mode,
        promise: Promise,
    ) {
        recognizer?.destroy()
        recognizer = null
        activeStopAction = null
        activeCancelAction = null

        val r =
            try {
                if (mode == SpeechRecognitionSupport.Mode.ON_DEVICE && Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                } else {
                    SpeechRecognizer.createSpeechRecognizer(context)
                }
            } catch (t: Throwable) {
                if (mode == SpeechRecognitionSupport.Mode.ON_DEVICE && standardAvailable()) {
                    startSession(language, SpeechRecognitionSupport.Mode.STANDARD, promise)
                } else {
                    promise.reject(
                        SpeechRecognitionSupport.ErrorCode.UNAVAILABLE.jsCode,
                        t.message ?: "could not start speech recognizer",
                        t,
                    )
                }
                return
            }
        recognizer = r

        var settled = false
        var stoppedByUser = false
        var cancelled = false
        var lastPartial: String? = null

        fun cleanup() {
            runCatching { r.destroy() }
            if (recognizer === r) {
                recognizer = null
                activeStopAction = null
                activeCancelAction = null
            }
        }

        fun resolveOnce(text: String?) {
            if (settled) return
            settled = true
            promise.resolve(text)
            cleanup()
        }

        fun rejectOnce(
            code: SpeechRecognitionSupport.ErrorCode,
            message: String,
        ) {
            if (settled) return
            settled = true
            promise.reject(code.jsCode, message)
            cleanup()
        }

        activeStopAction = {
            if (!settled) {
                stoppedByUser = true
                if (lastPartial != null) {
                    // The user explicitly accepted the visible text. Do not wait for another round trip.
                    resolveOnce(lastPartial)
                } else {
                    try {
                        r.stopListening()
                    } catch (_: Throwable) {
                        resolveOnce(lastPartial)
                    }
                }
            }
        }
        activeCancelAction = {
            if (!settled) {
                cancelled = true
                try {
                    r.cancel()
                } catch (_: Throwable) {
                    // Best effort cancel before destroying.
                }
                resolveOnce(null)
            }
        }

        r.setRecognitionListener(
            object : RecognitionListener {
                private var transcriptLanguage = language

                override fun onLanguageDetection(results: Bundle) {
                    val isAuto = language == "auto" || language.startsWith("auto-")
                    if (Build.VERSION.SDK_INT < 34 || !isAuto || settled || cancelled) return
                    val confidence = results.getInt(SpeechRecognizer.LANGUAGE_DETECTION_CONFIDENCE_LEVEL)
                    if (confidence < SpeechRecognizer.LANGUAGE_DETECTION_CONFIDENCE_LEVEL_CONFIDENT) return
                    val detected = results.getString(SpeechRecognizer.DETECTED_LANGUAGE)?.substringBefore('-')
                    if (detected == "ml" || detected == "hi" || detected == "en") {
                        transcriptLanguage = detected
                        // Do not accept a stale Latin guess when the service subsequently detects Malayalam or Hindi.
                        if ((detected == "ml" || detected == "hi") && lastPartial != null &&
                            SpeechRecognitionSupport.chooseTranscript(listOfNotNull(lastPartial), detected) == null
                        ) {
                            lastPartial = null
                            emitOnPartial("")
                        }
                    }
                }

                override fun onResults(results: Bundle) {
                    if (settled || cancelled) return
                    val final = SpeechRecognitionSupport.extractTranscript(results, transcriptLanguage)
                        ?: lastPartial?.let { SpeechRecognitionSupport.chooseTranscript(listOf(it), transcriptLanguage) }
                    if (final != null) {
                        resolveOnce(final)
                    } else if ((transcriptLanguage == "ml" || transcriptLanguage == "hi") &&
                        !results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).isNullOrEmpty()
                    ) {
                        rejectOnce(SpeechRecognitionSupport.ErrorCode.LANGUAGE, "Transcript unavailable")
                    } else {
                        rejectOnce(SpeechRecognitionSupport.ErrorCode.NO_SPEECH, "nothing heard")
                    }
                }

                override fun onPartialResults(partialResults: Bundle?) {
                    if (settled || cancelled) return
                    val partial = SpeechRecognitionSupport.extractTranscript(partialResults, transcriptLanguage) ?: return
                    if (partial == lastPartial) return
                    lastPartial = partial
                    emitOnPartial(partial)
                }

                override fun onError(error: Int) {
                    if (settled) return
                    if (cancelled) {
                        resolveOnce(null)
                        return
                    }
                    if (lastPartial != null) {
                        val mapped = SpeechRecognitionSupport.mapError(error)
                        if (mapped == SpeechRecognitionSupport.ErrorCode.NO_SPEECH) {
                            resolveOnce(lastPartial)
                            return
                        }
                    }
                    if (
                        !stoppedByUser && SpeechRecognitionSupport.shouldFallbackToStandard(
                            mode = mode,
                            androidError = error,
                            hasPartialOrSpeech = lastPartial != null,
                            standardAvailable = standardAvailable(),
                        )
                    ) {
                        settled = true
                        cleanup()
                        startSession(language, SpeechRecognitionSupport.Mode.STANDARD, promise)
                        return
                    }
                    // For auto-* modes, if the preferred pack fails with a language/availability error, retry en-IN in standard mode.
                    val mappedError = SpeechRecognitionSupport.mapError(error)
                    if (
                        !stoppedByUser &&
                        lastPartial == null &&
                        (language == "auto" || language.startsWith("auto-")) &&
                        (mappedError == SpeechRecognitionSupport.ErrorCode.LANGUAGE ||
                            mappedError == SpeechRecognitionSupport.ErrorCode.UNAVAILABLE) &&
                        standardAvailable()
                    ) {
                        settled = true
                        cleanup()
                        startSession("en", SpeechRecognitionSupport.Mode.STANDARD, promise)
                        return
                    }
                    rejectOnce(
                        mappedError,
                        "speech recognition failed ($error)",
                    )
                }

                override fun onReadyForSpeech(params: Bundle?) = Unit

                override fun onBeginningOfSpeech() = Unit

                override fun onRmsChanged(rmsdB: Float) = Unit

                override fun onBufferReceived(buffer: ByteArray?) = Unit

                override fun onEndOfSpeech() = Unit

                override fun onEvent(
                    eventType: Int,
                    params: Bundle?,
                ) = Unit
            },
        )

        try {
            r.startListening(
                SpeechRecognitionSupport.buildIntent(
                    language = language,
                    preferOffline = mode == SpeechRecognitionSupport.Mode.ON_DEVICE,
                ),
            )
        } catch (t: Throwable) {
            if (mode == SpeechRecognitionSupport.Mode.ON_DEVICE && standardAvailable()) {
                settled = true
                cleanup()
                startSession(language, SpeechRecognitionSupport.Mode.STANDARD, promise)
            } else {
                rejectOnce(
                    SpeechRecognitionSupport.ErrorCode.UNAVAILABLE,
                    t.message ?: "could not start listening",
                )
            }
        }
    }

    override fun getVoiceLanguage(): String =
        context
            .getSharedPreferences(PREFS_SPEECH, android.content.Context.MODE_PRIVATE)
            .getString(KEY_VOICE_LANGUAGE, "") ?: ""

    override fun setVoiceLanguage(language: String) {
        val clean =
            when (language) {
                "auto", "en", "ml", "hi" -> language
                else -> ""
            }
        context
            .getSharedPreferences(PREFS_SPEECH, android.content.Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_VOICE_LANGUAGE, clean)
            .apply()
    }

    override fun stopListening() {
        UiThreadUtil.runOnUiThread { activeStopAction?.invoke() }
    }

    override fun cancelListening() {
        UiThreadUtil.runOnUiThread { activeCancelAction?.invoke() }
    }

    override fun speak(
        text: String,
        language: String,
    ) {
        UiThreadUtil.runOnUiThread {
            val engine = tts
            if (engine == null) {
                pending = text to language
                tts =
                    TextToSpeech(context) { status ->
                        ttsReady = status == TextToSpeech.SUCCESS
                        pending?.let { (t, l) -> if (ttsReady) say(t, l) }
                        pending = null
                    }
            } else if (ttsReady) {
                say(text, language)
            } else {
                pending = text to language
            }
        }
    }

    private fun say(
        text: String,
        language: String,
    ) {
        val engine = tts ?: return
        engine.setLanguage(SpeechRecognitionSupport.locale(language))
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
    }

    override fun stopSpeaking() {
        UiThreadUtil.runOnUiThread { tts?.stop() }
    }

    override fun invalidate() {
        UiThreadUtil.runOnUiThread {
            activeCancelAction?.invoke()
            recognizer?.destroy()
            recognizer = null
            tts?.shutdown()
            tts = null
        }
        super.invalidate()
    }

    private companion object {
        const val UTTERANCE_ID = "payplan-ask"
        const val PREFS_SPEECH = "payplan_speech"
        const val KEY_VOICE_LANGUAGE = "voice_language"
    }
}
