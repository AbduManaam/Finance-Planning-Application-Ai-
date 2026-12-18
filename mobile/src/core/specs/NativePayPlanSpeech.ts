import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding to the phone's own speech (FR-26, FR-59): speech
 * recognition (using the system service for auto mode before Android 14,
 * and preferring on-device switching where supported) and text-to-speech for the
 * reply. Implemented in Kotlin by PayPlanSpeechModule.
 */
export interface Spec extends TurboModule {
  /** True when on-device or standard Android speech recognition is available. */
  canListen(): boolean;
  /**
   * Listens once (needs the microphone permission), emitting live partials on
   * [onPartial] and resolving with recognised text (or null when cancelled).
   * Rejects with `permission_denied`, `no_speech`, `network`, or `unavailable`.
   */
  listen(language: string): Promise<string | null>;
  /** Stops capturing and asks Android to finalise what was heard so far. */
  stopListening(): void;
  /** Saved preferred voice recognition language ('auto' | 'en' | 'ml' | 'hi' | ''). */
  getVoiceLanguage(): string;
  /** Saves preferred voice recognition language. */
  setVoiceLanguage(language: string): void;
  /** Cancels the current listening session and resolves `listen` with null. */
  cancelListening(): void;
  /** Live partial transcripts during recognition. */
  readonly onPartial: CodegenTypes.EventEmitter<string>;
  /** Reads the text aloud with the phone's own voice. */
  speak(text: string, language: string): void;
  stopSpeaking(): void;
}

/** Null where the module is not built in (tests, older app builds). */
export default TurboModuleRegistry.get<Spec>('PayPlanSpeech');
