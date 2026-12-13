import { useCallback } from 'react';
import {
  speech as phoneSpeech,
  type Speech,
  type SpeechProblem,
} from '../../../core/speech';
import type { Language } from '../../../core/store';
import {
  parseSpokenSpend,
  type SpokenSpend,
} from '../../../domain/spokenSpend';
import { useSpeechCapture } from './useSpeechCapture';

export type { Speech, SpeechProblem } from '../../../core/speech';
export type { SpokenSpend } from '../../../domain/spokenSpend';

export interface VoiceSpend {
  /** False only when the phone has neither an on-device nor a standard speech service. */
  canListen: boolean;
  listening: boolean;
  /** Live partial transcript while listening. */
  partial: string;
  /** Problem from the latest attempt, or null if succeeded or cancelled. */
  problem: SpeechProblem | null;
  /** Backward-compatible boolean alias for `problem === 'no_speech'`. */
  missed: boolean;
  /**
   * Listens once and reads the spend; null when cancelled or nothing was heard.
   * Nothing is saved: the Add spend sheet opens filled in (FR-26).
   */
  listen(language: Language): Promise<SpokenSpend | null>;
  stop(): void;
  cancel(): void;
  openSettings(): void;
}

/** "Spent 200 on tea" by voice, with Android speech recognition (FR-26, FR-59). */
export function useVoiceSpend(speech: Speech = phoneSpeech): VoiceSpend {
  const cap = useSpeechCapture(speech);

  const listen = useCallback(
    async (language: Language) => {
      const heard = await cap.capture(language);
      return heard === null ? null : parseSpokenSpend(heard);
    },
    [cap],
  );

  return {
    canListen: cap.canListen,
    listening: cap.listening,
    partial: cap.partial,
    problem: cap.problem,
    missed: cap.problem === 'no_speech',
    listen,
    stop: cap.stop,
    cancel: cap.cancel,
    openSettings: cap.openSettings,
  };
}
