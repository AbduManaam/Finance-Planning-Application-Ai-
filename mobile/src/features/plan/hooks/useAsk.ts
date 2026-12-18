import { useCallback, useEffect, useRef, useState } from 'react';
import {
  speech as phoneSpeech,
  type Speech,
  type SpeechProblem,
} from '../../../core/speech';
import type { FixedCost, Language, Persona, Spend } from '../../../core/store';
import { answer, type Answer } from '../../../domain/ask/answer';
import { chipsFor, STARTERS, type Chip } from '../../../domain/ask/chips';
import { route, type Question } from '../../../domain/ask/router';
import { isoDay } from '../../../domain/cycle';
import type { Rule } from '../../../domain/plan';
import { detectTextLanguage } from '../../../domain/spokenSpend';
import { firstMonthPoolForCycle, useHome } from './useHome';
import { useMonthEnd } from './useMonthEnd';
import { usePlan } from './usePlan';
import { useSpeechCapture, type VoiceLanguageChoice } from './useSpeechCapture';

export type { Answer, GoalShift } from '../../../domain/ask/answer';
export type { Chip } from '../../../domain/ask/chips';
export type { Question } from '../../../domain/ask/router';
export type { Persona } from '../../../core/store';
export type { Speech } from '../../../core/speech';

export type AskMessage =
  | { id: number; from: 'user'; text: string }
  | { id: number; from: 'user-question'; question: Question }
  | {
      id: number;
      from: 'payplan';
      answer: Answer;
      chips: Chip[];
      replyLanguage?: Language;
    }
  | { id: number; from: 'payplan-note'; note: Note };

/** What a Wait or Buy anyway tap says back. */
export type Note =
  | { kind: 'waited' }
  | { kind: 'bought'; amount: number; spendLeft: number; daily: number }
  | { kind: 'notSaved' };

type NewMessage = AskMessage extends infer M
  ? M extends AskMessage
    ? Omit<M, 'id'>
    : never
  : never;

export interface AskState {
  /** Home's figures are still loading: questions wait. */
  loading: boolean;
  messages: AskMessage[];
  busy: boolean;
  starters: readonly Question[];
  /** Voice (FR-59): available with on-device or standard Android speech recognition. */
  canListen: boolean;
  listening: boolean;
  partial: string;
  voiceProblem: SpeechProblem | null;
  voiceLanguage: VoiceLanguageChoice;
  switchVoiceLanguage(next: VoiceLanguageChoice): void;
  /** Listens once and asks what was heard; the reply is then read aloud. */
  listen(language: Language): Promise<void>;
  stopListening(): void;
  cancelListening(): void;
  openVoiceSettings(): void;
  /** The id of a reply to read aloud (the question came by voice). */
  speakReply: number | null;
  say(text: string, language: Language): void;
  /** Pro (clear, calm) or Buddy (casual): same numbers (FR-56). */
  persona: Persona;
  setPersona(persona: Persona): Promise<void>;
  /** A typed question, routed on the phone (FR-57); the reply's id. */
  ask(text: string): Promise<number | null>;
  /** A starter or a "Show more" question, already routed. */
  askQuestion(question: Question): Promise<void>;
  /** Wait / Buy anyway; Change plan is the screen's to open. */
  chip(chip: Chip): Promise<void>;
}

/** The assistant: engine numbers in fixed templates, no AI (FR-55, FR-57). */
export function useAsk(speech: Speech = phoneSpeech): AskState {
  const plan = usePlan();
  const home = useHome();
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const month = useMonthEnd();
  const [extra, setExtra] = useState<{
    fixedCosts: FixedCost[];
    standardRules: Rule[];
    lastMonthSpends: Spend[];
  } | null>(null);
  const [persona, setPersonaState] = useState<Persona>('pro');
  const [speakReply, setSpeakReply] = useState<number | null>(null);
  const cap = useSpeechCapture(speech);
  const nextId = useRef(1);
  const { store, math } = plan;
  const runningMonth = home.cycle?.scheduled ?? null;

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [fixedCosts, standardRules, before, profile] = await Promise.all([
          store.fixedCosts(),
          math.standardRules(),
          runningMonth === null
            ? Promise.resolve(null)
            : store.previousCycle(runningMonth),
          store.profile(),
        ]);
        const lastMonthSpends =
          before === null ? [] : await store.spends(before.start, before.end);
        if (live) {
          setPersonaState(profile?.persona === 'buddy' ? 'buddy' : 'pro');
          setExtra({
            fixedCosts,
            standardRules: standardRules ?? [],
            lastMonthSpends,
          });
        }
      } catch {
        if (live) {
          setExtra({ fixedCosts: [], standardRules: [], lastMonthSpends: [] });
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [store, math, runningMonth, plan.costs]);

  const setPersona = useCallback(
    async (p: Persona) => {
      setPersonaState(p);
      try {
        await store.setPersona(p);
      } catch {
        // The style still applies on this screen; it is saved next time.
      }
    },
    [store],
  );

  const push = useCallback((m: NewMessage) => {
    const id = nextId.current++;
    setMessages(list => [...list, { ...m, id } as AskMessage]);
    return id;
  }, []);

  const loading = home.loading || month.loading || extra === null;

  const reply = useCallback(
    async (q: Question, replyLanguage?: Language) => {
      setBusy(true);
      try {
        const ended = month.ended;
        const canComputeWithZeroBase =
          plan.error?.kind === 'shortfall' &&
          Boolean(home.cycle?.coverShortfallFromSavings);
        const a: Answer =
          home.failed || (plan.base === null && !canComputeWithZeroBase)
            ? { kind: 'failed' }
            : await answer(q, {
                math: plan.math,
                today: isoDay(plan.today),
                now: plan.today,
                spendMonth: home.spendMonth,
                spendLeft: home.spendLeft,
                daily: home.daily,
                daysLeft: home.daysLeft,
                spends: home.spends,
                goals: plan.goals,
                goalDates: home.goalDates,
                goalsPerMonth: home.goalsPerMonth,
                goalSchedule: home.goalSchedule?.schedule ?? null,
                nextPayDay: home.nextPayDay,
                fixedCosts: extra?.fixedCosts ?? [],
                toPlan: plan.base?.toPlan ?? 0,
                monthlyFixed: plan.base?.monthlyFixed ?? home.monthlyFixed ?? 0,
                rule:
                  home.rule === null || home.rule.id === 'zero'
                    ? null
                    : home.rule,
                standardRules: extra?.standardRules ?? [],
                daysInCycle: home.daysInCycle,
                floor: plan.dailyFloor,
                cycleStart: home.cycle?.start ?? null,
                buckets: home.buckets,
                lastMonth:
                  ended === null
                    ? null
                    : {
                        month: ended.cycle.scheduled,
                        spendPlan: ended.spendPlan,
                        spent: ended.spent,
                        percent: ended.percentSpent,
                        unspent: ended.unspent,
                        top: ended.categories[0] ?? null,
                      },
                lastMonthSpends: extra?.lastMonthSpends ?? [],
                fundedCapPaise:
                  home.accounting?.binding === 'funded'
                    ? home.accounting.fundedCapacity
                    : null,
                firstMonthPool: firstMonthPoolForCycle(
                  home.accounting,
                  home.goalSchedule,
                ),
              });
        return push({
          from: 'payplan',
          answer: a,
          chips: chipsFor(a, q),
          ...(replyLanguage ? { replyLanguage } : {}),
        });
      } finally {
        setBusy(false);
      }
    },
    [home, plan, month.ended, extra, push],
  );

  const ask = useCallback(
    async (text: string, replyLanguage?: Language) => {
      if (text.trim() === '' || loading) {
        return null;
      }
      const trimmed = text.trim();
      const detected =
        replyLanguage ??
        (/[\u0D00-\u0D7F]/.test(trimmed)
          ? 'ml'
          : /[\u0900-\u097F]/.test(trimmed)
          ? 'hi'
          : undefined);
      push({ from: 'user', text: trimmed });
      return reply(
        route(
          trimmed,
          plan.goals.map(g => g.name),
        ),
        detected,
      );
    },
    [loading, push, reply, plan.goals],
  );

  const askQuestion = useCallback(
    async (question: Question) => {
      if (loading) {
        return;
      }
      push({ from: 'user-question', question });
      await reply(question);
    },
    [loading, push, reply],
  );

  const listen = useCallback(
    async (language: Language) => {
      if (!cap.canListen || cap.listening || loading) {
        return;
      }
      speech.stopSpeaking();
      const autoLang =
        language === 'ml'
          ? 'auto-ml'
          : language === 'hi'
          ? 'auto-hi'
          : 'auto-en';
      const heard = await cap.capture(autoLang);
      if (heard !== null && heard.trim() !== '') {
        const spokenLang =
          cap.voiceLanguage !== 'auto'
            ? cap.voiceLanguage
            : detectTextLanguage(heard);
        const id = await ask(heard, spokenLang);
        setSpeakReply(id ?? null);
      }
    },
    [cap, loading, speech, ask],
  );

  const say = useCallback(
    (text: string, language: Language) => speech.speak(text, language),
    [speech],
  );

  const chip = useCallback(
    async (c: Chip) => {
      if (c.kind === 'more') {
        await askQuestion(c.next);
      } else if (c.kind === 'wait') {
        push({ from: 'payplan-note', note: { kind: 'waited' } });
      } else if (c.kind === 'buy') {
        // Buy anyway: the spend goes into the Spend bucket now (the user's
        // own tap; nothing is paid by PayPlan).
        const bucket = home.buckets.find(b => b.kind === 'spend');
        const ok =
          bucket !== undefined &&
          (await home.add({
            amount: c.amount,
            bucket: { name: bucket.name, kind: 'spend' },
            category: null,
            note: null,
          }));
        push({
          from: 'payplan-note',
          note: ok
            ? {
                kind: 'bought',
                amount: c.amount,
                spendLeft: c.spendLeftAfter,
                daily: c.dailyAfter,
              }
            : { kind: 'notSaved' },
        });
      }
    },
    [askQuestion, push, home],
  );

  return {
    loading,
    messages,
    busy,
    starters: STARTERS,
    canListen: cap.canListen,
    listening: cap.listening,
    partial: cap.partial,
    voiceProblem: cap.problem,
    voiceLanguage: cap.voiceLanguage,
    switchVoiceLanguage: cap.switchVoiceLanguage,
    listen,
    stopListening: cap.stop,
    cancelListening: cap.cancel,
    openVoiceSettings: cap.openSettings,
    speakReply,
    say,
    persona,
    setPersona,
    ask,
    askQuestion,
    chip,
  };
}
