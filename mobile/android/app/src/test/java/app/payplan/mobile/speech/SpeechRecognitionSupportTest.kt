package app.payplan.mobile.speech

import android.speech.SpeechRecognizer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SpeechRecognitionSupportTest {
    @Test
    fun `android speech error codes map to clear JS problem codes`() {
        assertEquals(
            SpeechRecognitionSupport.ErrorCode.PERMISSION_DENIED,
            SpeechRecognitionSupport.mapError(SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS),
        )
        assertEquals(
            SpeechRecognitionSupport.ErrorCode.NO_SPEECH,
            SpeechRecognitionSupport.mapError(SpeechRecognizer.ERROR_NO_MATCH),
        )
        assertEquals(
            SpeechRecognitionSupport.ErrorCode.NO_SPEECH,
            SpeechRecognitionSupport.mapError(SpeechRecognizer.ERROR_SPEECH_TIMEOUT),
        )
        assertEquals(
            SpeechRecognitionSupport.ErrorCode.NETWORK,
            SpeechRecognitionSupport.mapError(SpeechRecognizer.ERROR_NETWORK),
        )
        assertEquals(
            SpeechRecognitionSupport.ErrorCode.UNAVAILABLE,
            SpeechRecognitionSupport.mapError(SpeechRecognizer.ERROR_CLIENT),
        )
    }

    @Test
    fun `falls back from on-device to standard recognizer only when offline pack or recognizer fails`() {
        assertTrue(
            SpeechRecognitionSupport.shouldFallbackToStandard(
                mode = SpeechRecognitionSupport.Mode.ON_DEVICE,
                androidError = SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE,
                hasPartialOrSpeech = false,
                standardAvailable = true,
            ),
        )
        assertTrue(
            SpeechRecognitionSupport.shouldFallbackToStandard(
                mode = SpeechRecognitionSupport.Mode.ON_DEVICE,
                androidError = SpeechRecognizer.ERROR_SERVER_DISCONNECTED,
                hasPartialOrSpeech = false,
                standardAvailable = true,
            ),
        )
        assertFalse(
            SpeechRecognitionSupport.shouldFallbackToStandard(
                mode = SpeechRecognitionSupport.Mode.ON_DEVICE,
                androidError = SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS,
                hasPartialOrSpeech = false,
                standardAvailable = true,
            ),
        )
        assertFalse(
            SpeechRecognitionSupport.shouldFallbackToStandard(
                mode = SpeechRecognitionSupport.Mode.ON_DEVICE,
                androidError = SpeechRecognizer.ERROR_NO_MATCH,
                hasPartialOrSpeech = false,
                standardAvailable = true,
            ),
        )
        assertFalse(
            SpeechRecognitionSupport.shouldFallbackToStandard(
                mode = SpeechRecognitionSupport.Mode.ON_DEVICE,
                androidError = SpeechRecognizer.ERROR_CLIENT,
                hasPartialOrSpeech = true,
                standardAvailable = true,
            ),
        )
        assertFalse(
            SpeechRecognitionSupport.shouldFallbackToStandard(
                mode = SpeechRecognitionSupport.Mode.STANDARD,
                androidError = SpeechRecognizer.ERROR_CLIENT,
                hasPartialOrSpeech = false,
                standardAvailable = true,
            ),
        )
    }

    @Test
    fun `Malayalam selection uses Malayalam alternatives or asks for a retry`() {
        val candidates = listOf("chaya 30", "ചായ 30 രൂപ")
        assertEquals("ചായ 30 രൂപ", SpeechRecognitionSupport.chooseTranscript(candidates, "ml"))
        assertEquals(null, SpeechRecognitionSupport.chooseTranscript(listOf("chaya 30"), "ml"))
        assertEquals("chaya 30", SpeechRecognitionSupport.chooseTranscript(candidates, "en"))
        assertEquals("ചായ", SpeechRecognitionSupport.chooseTranscript(listOf("ചായ"), "auto-en"))
        assertEquals("ml-IN", SpeechRecognitionSupport.locale("auto-ml").toLanguageTag())
    }
}
