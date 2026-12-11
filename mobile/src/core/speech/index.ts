import { PermissionsAndroid } from 'react-native';
import NativePayPlanSpeech from '../specs/NativePayPlanSpeech';
import type { Language } from '../store';

/** The phone's speech, as the assistant uses it (FR-59). */
export interface Speech {
  canListen(): boolean;
  /** Asks for the microphone first; null when refused, unheard or failed. */
  listen(language: Language): Promise<string | null>;
  stopListening(): void;
  speak(text: string, language: Language): void;
  stopSpeaking(): void;
}

const native = NativePayPlanSpeech;

export const speech: Speech = {
  canListen: () => native?.canListen() ?? false,
  listen: async language => {
    if (native == null) {
      return null;
    }
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    );
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      return null;
    }
    return native.listen(language);
  },
  stopListening: () => native?.stopListening(),
  speak: (text, language) => native?.speak(text, language),
  stopSpeaking: () => native?.stopSpeaking(),
};
