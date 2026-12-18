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
    fun `Malayalam and Hindi selection prefer native scripts and expose locales`() {
        val mlCandidates = listOf("chaya 30", "ചായ 30 രൂപ")
        assertEquals("ചായ 30 രൂപ", SpeechRecognitionSupport.chooseTranscript(mlCandidates, "ml"))
        assertEquals("chaya 30", SpeechRecognitionSupport.chooseTranscript(listOf("chaya 30"), "ml"))
        assertEquals("chaya 30", SpeechRecognitionSupport.chooseTranscript(mlCandidates, "en"))
        assertEquals("ചായ", SpeechRecognitionSupport.chooseTranscript(listOf("ചായ"), "auto-en"))
        assertEquals("ml-IN", SpeechRecognitionSupport.locale("auto-ml").toLanguageTag())

        val hiCandidates = listOf("chai 30", "चाय 30 रुपये")
        assertEquals("चाय 30 रुपये", SpeechRecognitionSupport.chooseTranscript(hiCandidates, "hi"))
        assertEquals("hi-IN", SpeechRecognitionSupport.locale("hi").toLanguageTag())
        assertTrue(SpeechRecognitionSupport.preferStandard("ml"))
        assertTrue(SpeechRecognitionSupport.preferStandard("hi"))
        assertTrue(SpeechRecognitionSupport.preferStandard("auto"))
        assertFalse(SpeechRecognitionSupport.preferStandard("en"))
    }
}
