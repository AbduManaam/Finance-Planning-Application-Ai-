import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  store as appStore,
  StoreError,
  type ChooseResult,
  type Goal,
  type IncomeSource,
  type PayPlanStore,
  type PlanVersion,
} from '../../../core/store';
import {
  PlanMath,
  SPEND_FLOOR,
  daysInMonth,
  type PlanBase,
  type PlanError,
  type Rule,
  type RuleSummary,
} from '../../../domain/plan';

export type {
  Afford,
  Allocation,
  GoalDate,
  Kind,
  Period,
  PlanBase,
  PlanError,
  Rule,
  RuleId,
  RuleSummary,
  SpendStatus,
  Verdict,
} from '../../../domain/plan';

/** One rule card on the list. Every amount comes from the engine. */
export interface RuleOption {
  /** Stable per card: Custom has two presets under the one id. */
  key: string;
  rule: Rule;
  summary: RuleSummary;
  recommended: boolean;
}

export interface PlanState {
  loading: boolean;
  error: PlanError | null;
  base: PlanBase | null;
  options: RuleOption[];
  goals: Goal[];
  incomes: IncomeSource[];
  zeroRecommended: boolean;
  /** The saved plan, or null before the user chooses one. */
  current: PlanVersion | null;
  /** The user's lowest comfortable spend a day, in paise. */
  dailyFloor: number;
  /** Today, fixed while the screens are open so every figure uses one date. */
  today: Date;
  /** Days in this cycle (the calendar month until pay-day cycles, M5). */
  days: number;
  math: PlanMath;
  /** The store the plan was read from; Home saves spends to it. */
  store: PayPlanStore;
  reload(): Promise<void>;
  /** Saves the rule as the plan from today (FR-77 does not count onboarding, Q-N). */
  choose(rule: Rule, splitJson: string): Promise<ChooseResult | null>;
}

const Context = createContext<PlanState | null>(null);

/** "YYYY-MM-DD" for a Date (local time). */
export function isoDate(d: Date): string {
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Loads the inputs and asks the engine what each rule gives (FR-19–FR-21). */
export function PlanProvider({
  children,
  store = appStore,
  math = new PlanMath(),
  today = new Date(),
}: {
  children: React.ReactNode;
  store?: PayPlanStore;
  math?: PlanMath;
  today?: Date;
}): React.JSX.Element {
  const [state, setState] = useState<
    Pick<
      PlanState,
      | 'loading'
      | 'error'
      | 'base'
      | 'options'
      | 'goals'
      | 'incomes'
      | 'zeroRecommended'
      | 'current'
      | 'dailyFloor'
    >
  >({
    loading: true,
    error: null,
    base: null,
    options: [],
    goals: [],
    incomes: [],
    zeroRecommended: false,
    current: null,
    dailyFloor: SPEND_FLOOR,
  });
  const [fixedToday] = useState(today);
  const [fixedMath] = useState(math);

  const reload = useCallback(async () => {
    try {
      const [profile, incomes, costs, goals, planId] = await Promise.all([
        store.profile(),
        store.incomes(),
        store.fixedCosts(),
        store.goals(),
        store.planId(),
      ]);
      const current = await store.currentPlan(planId);
      const dailyFloor = profile?.dailyFloorPaise ?? SPEND_FLOOR;
      const ordered = [...goals].sort((a, b) => a.priority - b.priority);
      const base = await fixedMath.base(incomes, costs);
      if (!base.ok) {
        setState(s => ({
          ...s,
          loading: false,
          error: base.error,
          incomes,
          goals: ordered,
        }));
        return;
      }
      const [suggested, rules] = await Promise.all([
        fixedMath.recommend(profile?.occupation ?? null, incomes),
        fixedMath.standardRules(),
      ]);
      if (rules === null) {
        setState(s => ({
          ...s,
          loading: false,
          error: { kind: 'failed', code: 'rules' },
        }));
        return;
      }
      const summaries = await Promise.all(
        rules.map(r =>
          fixedMath.summary(base.value.toPlan, r, ordered, fixedToday),
        ),
      );
      const failed = summaries.find(r => !r.ok);
      if (failed && !failed.ok) {
        setState(s => ({ ...s, loading: false, error: failed.error }));
        return;
      }
      let badged = false;
      const options = rules.map((rule, i) => {
        const recommended = !badged && rule.id === suggested;
        badged ||= recommended;
        const summary = summaries[i];
        return {
          key: `${rule.id}#${i}`,
          rule,
          summary: summary.ok ? summary.value : (undefined as never),
          recommended,
        };
      });
      setState({
        loading: false,
        error: null,
        base: base.value,
        options,
        goals: ordered,
        incomes,
        zeroRecommended: suggested === 'zero',
        current,
        dailyFloor,
      });
    } catch (e) {
      if (e instanceof StoreError) {
        setState(s => ({
          ...s,
          loading: false,
          error: { kind: 'failed', code: e.code },
        }));
        return;
      }
      throw e;
    }
  }, [store, fixedMath, fixedToday]);

  useEffect(() => {
    reload();
  }, [reload]);

  const choose = useCallback(
    async (rule: Rule, splitJson: string): Promise<ChooseResult | null> => {
      try {
        const planId = await store.planId();
        const r = await store.choosePlan({
          planId,
          rule: rule.id,
          splitJson,
          reason: 'onboarding',
          effectiveFrom: isoDate(fixedToday),
        });
        if ('saved' in r) {
          setState(s => ({ ...s, current: r.saved }));
        }
        return r;
      } catch (e) {
        if (e instanceof StoreError) {
          return null;
        }
        throw e;
      }
    },
    [store, fixedToday],
  );

  const value = useMemo<PlanState>(
    () => ({
      ...state,
      today: fixedToday,
      days: daysInMonth(fixedToday),
      math: fixedMath,
      store,
      reload,
      choose,
    }),
    [state, fixedToday, fixedMath, store, reload, choose],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The plan choices. Must be used under PlanProvider. */
export function usePlan(): PlanState {
  const value = useContext(Context);
  if (value === null) {
    throw new Error('usePlan must be used inside PlanProvider');
  }
  return value;
}

/** Percent label for a share in basis points; a share, not money. */
export function percentOf(bp: number): number {
  return Math.round(bp / 100);
}

/** "75·15·10" from a rule's shares. */
export function sharesLabel(rule: Rule): string {
  return (rule.buckets ?? []).map(b => percentOf(b.bp)).join('·');
}
