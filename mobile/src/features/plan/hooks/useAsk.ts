import { useCallback, useEffect, useRef, useState } from 'react';
import type { FixedCost } from '../../../core/store';
import { answer, type Answer } from '../../../domain/ask/answer';
import { chipsFor, STARTERS, type Chip } from '../../../domain/ask/chips';
import { route, type Question } from '../../../domain/ask/router';
import { isoDay } from '../../../domain/cycle';
import { useHome } from './useHome';
import { usePlan } from './usePlan';

export type { Answer } from '../../../domain/ask/answer';
export type { Chip } from '../../../domain/ask/chips';
export type { Question } from '../../../domain/ask/router';

export type AskMessage =
  | { id: number; from: 'user'; text: string }
  | { id: number; from: 'user-question'; question: Question }
  | { id: number; from: 'payplan'; answer: Answer; chips: Chip[] }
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
  /** A typed question, routed on the phone (FR-57). */
  ask(text: string): Promise<void>;
  /** A starter or a "Show more" question, already routed. */
  askQuestion(question: Question): Promise<void>;
  /** Wait / Buy anyway; Change plan is the screen's to open. */
  chip(chip: Chip): Promise<void>;
}

/** The assistant: engine numbers in fixed templates, no AI (FR-55, FR-57). */
export function useAsk(): AskState {
  const plan = usePlan();
  const home = useHome();
  const [messages, setMessages] = useState<AskMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [fixedCosts, setFixedCosts] = useState<FixedCost[] | null>(null);
  const nextId = useRef(1);
  const { store } = plan;

  useEffect(() => {
    let live = true;
    store
      .fixedCosts()
      .then(c => live && setFixedCosts(c))
      .catch(() => live && setFixedCosts([]));
    return () => {
      live = false;
    };
  }, [store]);

  const push = useCallback((m: NewMessage) => {
    const id = nextId.current++;
    setMessages(list => [...list, { ...m, id } as AskMessage]);
  }, []);

  const loading = home.loading || fixedCosts === null;

  const reply = useCallback(
    async (q: Question) => {
      setBusy(true);
      try {
        const a: Answer = home.failed
          ? { kind: 'failed' }
          : await answer(q, {
              math: plan.math,
              today: isoDay(plan.today),
              spendMonth: home.spendMonth,
              spendLeft: home.spendLeft,
              daily: home.daily,
              daysLeft: home.daysLeft,
              spends: home.spends,
              goals: plan.goals,
              goalDates: home.goalDates,
              goalsPerMonth: home.goalsPerMonth,
              nextPayDay: home.nextPayDay,
              fixedCosts: fixedCosts ?? [],
            });
        push({ from: 'payplan', answer: a, chips: chipsFor(a, q) });
      } finally {
        setBusy(false);
      }
    },
    [home, plan.math, plan.today, plan.goals, fixedCosts, push],
  );

  const ask = useCallback(
    async (text: string) => {
      if (text.trim() === '' || loading) {
        return;
      }
      push({ from: 'user', text: text.trim() });
      await reply(
        route(
          text,
          plan.goals.map(g => g.name),
        ),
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
    ask,
    askQuestion,
    chip,
  };
}
