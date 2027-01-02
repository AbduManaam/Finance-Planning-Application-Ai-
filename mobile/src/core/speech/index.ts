import { Linking, PermissionsAndroid } from 'react-native';
import NativePayPlanSpeech from '../specs/NativePayPlanSpeech';
import type { Language } from '../store';

export type SpeechLanguage =
  | Language
  | 'auto'
  | 'auto-en'
  | 'auto-ml'
  | 'auto-hi';
export type VoiceLanguageChoice = 'auto' | 'en' | 'ml' | 'hi';
export type SpeechProblem =
  | 'language'
  | 'permission_denied'
  | 'no_speech'
  | 'network'
  | 'unavailable';

export class SpeechError extends Error {
  constructor(readonly problem: SpeechProblem) {
    super(problem);
    this.name = 'SpeechError';
  }
}

/** The phone's speech, as PayPlan uses it for Voice spend & Ask (FR-26, FR-59). */
export interface Speech {
  canListen(): boolean;
  /**
   * Asks for microphone permission first. Resolves to recognised text, or
   * null when cancelled. Throws [SpeechError] on permission/mic/network failures.
   */
  listen(language: SpeechLanguage): Promise<string | null>;
  stopListening(): void;
  cancelListening?(): void;
  onPartial?(listener: (text: string) => void): () => void;
  getVoiceLanguage?(): string;
  setVoiceLanguage?(language: string): void;
  openSettings?(): Promise<void>;
  speak(text: string, language: Language): void;
  stopSpeaking(): void;
}

const native = NativePayPlanSpeech;
let requestId = 0;

const PROBLEMS: readonly SpeechProblem[] = [
  'language',
  'permission_denied',
  'no_speech',
  'network',
  'unavailable',
];

function toProblem(code: unknown): SpeechProblem {
  return typeof code === 'string' &&
    (PROBLEMS as readonly string[]).includes(code)
    ? (code as SpeechProblem)
    : 'unavailable';
}

export const speech: Speech = {
  canListen: () => native?.canListen() ?? false,
  listen: async language => {
    if (native == null) {
      throw new SpeechError('unavailable');
    }
    const id = ++requestId;
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    ).catch(() => PermissionsAndroid.RESULTS.DENIED);
    // A cancelled permission prompt must never start a microphone later.
    if (id !== requestId) return null;
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new SpeechError('permission_denied');
    }
    try {
      return await native.listen(language);
    } catch (e) {
      throw new SpeechError(toProblem((e as { code?: unknown } | null)?.code));
    }
  },
  stopListening: () => {
    requestId++;
    native?.stopListening();
  },
  cancelListening: () => {
    requestId++;
    native?.cancelListening();
  },
  onPartial: listener => {
    const sub = native?.onPartial?.(listener);
    return () => sub?.remove();
  },
  getVoiceLanguage: (): VoiceLanguageChoice => {
    const raw = native?.getVoiceLanguage?.();
    return raw === 'en' || raw === 'ml' || raw === 'hi' ? raw : 'auto';
  },
  setVoiceLanguage: lang => native?.setVoiceLanguage?.(lang),
  openSettings: () => Linking.openSettings(),
  speak: (text, language) => native?.speak(text, language),
  stopSpeaking: () => native?.stopSpeaking(),
};
