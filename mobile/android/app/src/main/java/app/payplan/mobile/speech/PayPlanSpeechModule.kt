package app.payplan.mobile.speech

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import app.payplan.mobile.specs.NativePayPlanSpeechSpec
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import java.util.Locale

/**
 * TurboModule for the assistant's voice (FR-59): one question by on-device
 * speech recognition, and replies read aloud by the phone's text-to-speech.
 * Only the on-device recogniser is used (Android 12+), so audio never leaves
 * the phone; elsewhere [canListen] is false and the user types. Nothing heard
 * or said is stored or logged.
 */
class PayPlanSpeechModule(
    private val context: ReactApplicationContext,
) : NativePayPlanSpeechSpec(context) {
    private var recognizer: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private var pending: Pair<String, String>? = null

    override fun canListen(): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

    override fun listen(
        language: String,
        promise: Promise,
    ) {
        UiThreadUtil.runOnUiThread {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)
            ) {
                promise.resolve(null)
                return@runOnUiThread
            }
            recognizer?.destroy()
            val r = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            recognizer = r
            var settled = false

            fun finish(text: String?) {
                if (settled) return
                settled = true
                promise.resolve(text)
                r.destroy()
                if (recognizer === r) recognizer = null
            }
            r.setRecognitionListener(
                object : RecognitionListener {
                    override fun onResults(results: Bundle) =
                        finish(results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull())

                    override fun onError(error: Int) = finish(null)

                    override fun onReadyForSpeech(params: Bundle?) = Unit

                    override fun onBeginningOfSpeech() = Unit

                    override fun onRmsChanged(rmsdB: Float) = Unit

                    override fun onBufferReceived(buffer: ByteArray?) = Unit

                    override fun onEndOfSpeech() = Unit

                    override fun onPartialResults(partialResults: Bundle?) = Unit

                    override fun onEvent(
                        eventType: Int,
                        params: Bundle?,
                    ) = Unit
                },
            )
            r.startListening(
                Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale(language).toLanguageTag())
                    .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true),
            )
        }
    }

    override fun stopListening() {
        UiThreadUtil.runOnUiThread { recognizer?.stopListening() }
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
        engine.setLanguage(locale(language))
        engine.speak(text, TextToSpeech.QUEUE_FLUSH, null, UTTERANCE_ID)
    }

    override fun stopSpeaking() {
        UiThreadUtil.runOnUiThread { tts?.stop() }
    }

    override fun invalidate() {
        UiThreadUtil.runOnUiThread {
            recognizer?.destroy()
            recognizer = null
            tts?.shutdown()
            tts = null
        }
        super.invalidate()
    }

    private fun locale(language: String): Locale = Locale.forLanguageTag(if (language == "ml") "ml-IN" else "en-IN")

    private companion object {
        const val UTTERANCE_ID = "payplan-ask"
    }
}
