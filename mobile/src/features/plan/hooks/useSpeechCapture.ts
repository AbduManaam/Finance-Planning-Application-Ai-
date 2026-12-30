import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
import {
  SpeechError,
  type Speech,
  type SpeechProblem,
  type SpeechLanguage,
  type VoiceLanguageChoice,
} from '../../../core/speech';

export type { VoiceLanguageChoice } from '../../../core/speech';

export interface SpeechCapture {
  canListen: boolean;
  listening: boolean;
  partial: string;
  problem: SpeechProblem | null;
  voiceLanguage: VoiceLanguageChoice;
  capture(language: SpeechLanguage): Promise<string | null>;
  switchVoiceLanguage(next: VoiceLanguageChoice): void;
  stop(): void;
  cancel(): void;
  clearProblem(): void;
  openSettings(): void;
}

function asVoiceChoice(raw: string | undefined): VoiceLanguageChoice {
  if (raw === 'en' || raw === 'ml' || raw === 'hi' || raw === 'auto') {
    return raw;
  }
  return 'auto';
}

/**
 * Shared microphone capture state for Add by voice (FR-26) and Ask (FR-59):
 * streams partial transcripts, handles live language switching and cancellation
 * without error, and maps native speech failures cleanly.
 */
export function useSpeechCapture(speech: Speech): SpeechCapture {
  const [canListen] = useState(() => speech.canListen());
  const [listening, setListening] = useState(false);
  const [partial, setPartial] = useState('');
  const [problem, setProblem] = useState<SpeechProblem | null>(null);
  const [voiceLanguage, setVoiceLanguage] = useState<VoiceLanguageChoice>(() =>
    asVoiceChoice(speech.getVoiceLanguage?.()),
  );
  const voiceLanguageRef = useRef<VoiceLanguageChoice>(voiceLanguage);
  voiceLanguageRef.current = voiceLanguage;
  const active = useRef(0);
  const sequence = useRef(0);
  const pendingRestartRef = useRef<VoiceLanguageChoice | null>(null);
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
    async (defaultLanguage: SpeechLanguage): Promise<string | null> => {
      if (!canListen || active.current) {
        return null;
      }
      const id = ++sequence.current;
      active.current = id;
      pendingRestartRef.current = null;
      setListening(true);
      setPartial('');
      setProblem(null);
      const unsubscribe = speech.onPartial?.(text => {
        if (active.current === id) {
          setPartial(text);
        }
      });
      try {
        let nextLang: SpeechLanguage =
          voiceLanguageRef.current === 'auto'
            ? defaultLanguage
            : voiceLanguageRef.current;
        while (active.current === id) {
          pendingRestartRef.current = null;
          let heard: string | null;
          try {
            heard = await speech.listen(nextLang);
          } catch (e) {
            if (active.current !== id) {
              return null;
            }
            if (pendingRestartRef.current !== null) {
              const chosen: VoiceLanguageChoice = pendingRestartRef.current;
              nextLang = chosen === 'auto' ? defaultLanguage : chosen;
              setPartial('');
              setProblem(null);
              continue;
            }
            if (e instanceof SpeechError) {
              setProblem(e.problem);
              return null;
            }
            throw e;
          }
          if (active.current !== id) {
            return null;
          }
          if (pendingRestartRef.current !== null) {
            const chosen: VoiceLanguageChoice = pendingRestartRef.current;
            nextLang = chosen === 'auto' ? defaultLanguage : chosen;
            setPartial('');
            setProblem(null);
            continue;
          }
          if (heard === null || heard.trim() === '') {
            setProblem('no_speech');
            return null;
          }
          return heard;
        }
        return null;
      } finally {
        unsubscribe?.();
        if (active.current === id) {
          active.current = 0;
          pendingRestartRef.current = null;
          setListening(false);
          setPartial('');
        }
      }
    },
    [canListen, speech],
  );

  const switchVoiceLanguage = useCallback(
    (next: VoiceLanguageChoice) => {
      voiceLanguageRef.current = next;
      setVoiceLanguage(next);
      speech.setVoiceLanguage?.(next);
      if (active.current !== 0) {
        pendingRestartRef.current = next;
        setPartial('');
        setProblem(null);
        (speech.cancelListening ?? speech.stopListening).call(speech);
      }
    },
    [speech],
  );

  const stop = useCallback(() => {
    speech.stopListening();
  }, [speech]);

  const cancel = useCallback(() => {
    active.current = 0;
    pendingRestartRef.current = null;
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
    voiceLanguage,
    capture,
    switchVoiceLanguage,
    stop,
    cancel,
    clearProblem,
    openSettings,
  };
}
