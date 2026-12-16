import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import {
  SpeechError,
  type Speech,
  type SpeechProblem,
  type SpeechLanguage,
} from '../../../core/speech';

export interface SpeechCapture {
  canListen: boolean;
  listening: boolean;
  partial: string;
  problem: SpeechProblem | null;
  capture(language: SpeechLanguage): Promise<string | null>;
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
  const active = useRef(0);
  const sequence = useRef(0);
  useEffect(
    () => () => {
      if (active.current) {
        active.current = 0;
        speech.cancelListening?.();
      }
    },
    [speech],
  );

  const capture = useCallback(
    async (language: SpeechLanguage): Promise<string | null> => {
      if (!canListen || active.current) {
        return null;
      }
      const id = ++sequence.current;
      active.current = id;
      setListening(true);
      setPartial('');
      setProblem(null);
      const unsubscribe = speech.onPartial?.(text => {
        if (active.current === id) {
          setPartial(text);
        }
      });
      try {
        const heard = await speech.listen(language);
        if (active.current !== id) {
          return null;
        }
        if (heard === null || heard.trim() === '') {
          setProblem('no_speech');
          return null;
        }
        return heard;
      } catch (e) {
        if (active.current !== id) {
          return null;
        }
        if (e instanceof SpeechError) {
          setProblem(e.problem);
          return null;
        }
        throw e;
      } finally {
        unsubscribe?.();
        if (active.current === id) {
          active.current = 0;
          setListening(false);
          setPartial('');
        }
      }
    },
    [canListen, speech],
  );

  const stop = useCallback(() => {
    speech.stopListening();
  }, [speech]);

  const cancel = useCallback(() => {
    active.current = 0;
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
