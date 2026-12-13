import { useCallback, useRef, useState } from 'react';
import { Linking } from 'react-native';
import {
  SpeechError,
  type Speech,
  type SpeechProblem,
} from '../../../core/speech';
import type { Language } from '../../../core/store';

export interface SpeechCapture {
  canListen: boolean;
  listening: boolean;
  partial: string;
  problem: SpeechProblem | null;
  capture(language: Language): Promise<string | null>;
  stop(): void;
  cancel(): void;
  clearProblem(): void;
  openSettings(): void;
}

/**
 * Shared microphone capture state for Add by voice (FR-26) and Ask (FR-59):
 * streams partial transcripts, handles cancellation without error, and maps
 * native speech failures cleanly.
 */
export function useSpeechCapture(speech: Speech): SpeechCapture {
  const [canListen] = useState(() => speech.canListen());
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [problem, setProblem] = useState<SpeechProblem | null>(null);
  const cancelledRef = useRef(false);

  const capture = useCallback(
    async (language: Language): Promise<string | null> => {
      if (!canListen || listening) {
        return null;
      }
      cancelledRef.current = false;
      setListening(true);
      setPartial('');
      setProblem(null);
      const unsubscribe = speech.onPartial?.(text => {
        if (!cancelledRef.current) {
          setPartial(text);
        }
      });
      try {
        const heard = await speech.listen(language);
        if (cancelledRef.current) {
          return null;
        }
        if (heard === null || heard.trim() === '') {
          setProblem('no_speech');
          return null;
        }
        return heard;
      } catch (e) {
        if (cancelledRef.current) {
          return null;
        }
        if (e instanceof SpeechError) {
          setProblem(e.problem);
          return null;
        }
        throw e;
      } finally {
        unsubscribe?.();
        setListening(false);
        setPartial('');
      }
    },
    [canListen, listening, speech],
  );

  const stop = useCallback(() => {
    speech.stopListening();
  }, [speech]);

  const cancel = useCallback(() => {
    cancelledRef.current = true;
    (speech.cancelListening ?? speech.stopListening).call(speech);
    setListening(false);
    setPartial('');
    setProblem(null);
  }, [speech]);

  const clearProblem = useCallback(() => setProblem(null), []);

  const openSettings = useCallback(() => {
    (speech.openSettings
      ? speech.openSettings()
      : Linking.openSettings()
    ).catch(() => {});
  }, [speech]);

  return {
    canListen,
    listening,
    partial,
    problem,
    capture,
    stop,
    cancel,
    clearProblem,
    openSettings,
  };
}
