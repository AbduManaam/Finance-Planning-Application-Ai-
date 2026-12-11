import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding to the phone's own speech (FR-59): on-device speech
 * recognition for a question and text-to-speech for the reply. Implemented in
 * Kotlin by PayPlanSpeechModule. Audio never leaves the phone: listening
 * works only where Android has an on-device recogniser (Android 12+).
 */
export interface Spec extends TurboModule {
  /** True when an on-device recogniser is available. */
  canListen(): boolean;
  /**
   * Listens once (needs the microphone permission) and resolves with the
   * recognised text, or null when nothing was heard or it failed.
   */
  listen(language: string): Promise<string | null>;
  stopListening(): void;
  /** Reads the text aloud with the phone's own voice. */
  speak(text: string, language: string): void;
  stopSpeaking(): void;
}

/** Null where the module is not built in (tests, older app builds). */
export default TurboModuleRegistry.get<Spec>('PayPlanSpeech');
