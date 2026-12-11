import { useCallback, useState } from 'react';
import { speech as phoneSpeech, type Speech } from '../../../core/speech';
import type { Language } from '../../../core/store';
import {
  parseSpokenSpend,
  type SpokenSpend,
} from '../../../domain/spokenSpend';

export type { Speech } from '../../../core/speech';
export type { SpokenSpend } from '../../../domain/spokenSpend';

export interface VoiceSpend {
  /** False where the phone has no on-device recogniser: Add by voice is hidden. */
  canListen: boolean;
  listening: boolean;
  /** Nothing was heard, or the microphone was refused. */
  missed: boolean;
  /**
   * Listens once and reads the spend; null when nothing was heard. Nothing
   * is saved: the Add spend sheet opens filled in (FR-26).
   */
  listen(language: Language): Promise<SpokenSpend | null>;
}

/** "Spent 200 on tea" by voice, with the phone's on-device speech (FR-26, FR-59). */
export function useVoiceSpend(speech: Speech = phoneSpeech): VoiceSpend {
  const [canListen] = useState(() => speech.canListen());
  const [listening, setListening] = useState(false);
  const [missed, setMissed] = useState(false);

  const listen = useCallback(
    async (language: Language) => {
      if (!canListen || listening) {
        return null;
      }
      setListening(true);
      setMissed(false);
      let heard: string | null = null;
      try {
        heard = await speech.listen(language);
      } finally {
        setListening(false);
      }
      if (heard === null || heard.trim() === '') {
        setMissed(true);
        return null;
      }
      return parseSpokenSpend(heard);
    },
    [canListen, listening, speech],
  );

  return { canListen, listening, missed, listen };
}
