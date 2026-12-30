import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  onStoreChanged,
  store as appStore,
  StoreError,
  type ChooseResult,
  type FixedCost,
  type Goal,
  type IncomeSource,
  type PayPlanStore,
  type PlanChangeReason,
  type PlanVersion,
  type Profile,
  type StoreArea,
} from '../../../core/store';
import {
  planAt,
  readSplit,
  scheduledChange,
  withoutMoves,
} from '../../../domain/planVersions';
import {
  PlanMath,
  SPEND_FLOOR,
  daysInMonth,
  type PlanBase,
  type PlanError,
  type Rule,
  type RuleSummary,
} from '../../../domain/plan';

export type { PlanVersion } from '../../../core/store';
export {
  INVEST_COUNTS,
  monthOf,
  type Afford,
  type Allocation,
  type BonusChoice,
  type CycleIncomeKind,
  type CycleIncomeResult,
  type GoalDate,
  type GoalMonthAllocation,
  type GoalSimMonth,
  type GoalSimulation,
  type Kind,
  type Period,
  type PlanBase,
  type PlanError,
  type Rule,
  type RuleId,
  type RuleSummary,
  type SpendStatus,
  type Verdict,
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
  costs: FixedCost[];
  zeroRecommended: boolean;
  /** The plan in force today, or null before the user chooses one. */
  current: PlanVersion | null;
  /** A change saved for a later month and not cancelled (FR-49). */
  scheduled: PlanVersion | null;
  /** Every saved version, oldest first (FR-50). */
  history: PlanVersion[];
  /** Encrypted user profile on this phone. */
  profile: Profile | null;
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
  /** Saves the optional display name on the encrypted local profile. */
  saveDisplayName(name: string | null): Promise<boolean>;
  /** Saves the rule as the plan from today (FR-77 does not count onboarding, Q-N). */
  choose(rule: Rule, splitJson: string): Promise<ChooseResult | null>;
  /**
   * Saves a change as a new version (FR-45, FR-46, FR-50): right now (the
   * split carries the engine's moves, FR-48), or from a pay date ahead.
   */
  change(
    splitJson: string,
    rule: Rule,
    when: { kind: 'now' } | { kind: 'from'; day: string; nextMonth: boolean },
  ): Promise<ChooseResult | null>;
  /** Cancels the scheduled change: the plan in force carries on (FR-49). */
  cancelScheduled(): Promise<ChooseResult | null>;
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
  subscribe,
}: {
  children: React.ReactNode;
  store?: PayPlanStore;
  math?: PlanMath;
  today?: Date;
  subscribe?: (listener: (area: StoreArea) => void) => () => void;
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
      | 'costs'
      | 'zeroRecommended'
      | 'current'
      | 'scheduled'
      | 'history'
      | 'profile'
      | 'dailyFloor'
    >
  >({
    loading: true,
    error: null,
    base: null,
    options: [],
    goals: [],
    incomes: [],
    costs: [],
    zeroRecommended: false,
    current: null,
    scheduled: null,
    history: [],
    profile: null,
    dailyFloor: SPEND_FLOOR,
  });
  const [fixedToday] = useState(today);
  const [fixedMath] = useState(math);
  const reloadSeqRef = React.useRef(0);

  const reload = useCallback(async () => {
    const seq = ++reloadSeqRef.current;
    try {
      const [profile, incomes, costs, goals, planId] = await Promise.all([
        store.profile(),
        store.incomes(),
        store.fixedCosts(),
        store.goals(),
        store.planId(),
      ]);
      if (reloadSeqRef.current !== seq) {
        return;
      }
      const history = [...(await store.planHistory(planId))].sort(
        (a, b) => a.id - b.id,
      );
      if (reloadSeqRef.current !== seq) {
        return;
      }
      const day = isoDate(fixedToday);
      const current = planAt(history, day);
      const scheduled = scheduledChange(history, day);
      const dailyFloor = profile?.dailyFloorPaise ?? SPEND_FLOOR;
      const ordered = [...goals].sort((a, b) => a.priority - b.priority);
      const base = await fixedMath.base(incomes, costs);
      if (reloadSeqRef.current !== seq) {
        return;
      }
      if (!base.ok) {
        setState(s => ({
          ...s,
          loading: false,
          error: base.error,
          base: null,
          options: [],
          incomes,
          costs,
          goals: ordered,
          current,
          scheduled,
          history,
          profile,
          dailyFloor,
        }));
        return;
      }
      const [suggested, rules] = await Promise.all([
        fixedMath.recommend(profile?.occupation ?? null, incomes),
        fixedMath.standardRules(),
      ]);
      if (reloadSeqRef.current !== seq) {
        return;
      }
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
      if (reloadSeqRef.current !== seq) {
        return;
      }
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
        costs,
        zeroRecommended: suggested === 'zero',
        current,
        scheduled,
        history,
        profile,
        dailyFloor,
      });
    } catch (e) {
      if (reloadSeqRef.current !== seq) {
        return;
      }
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

  const watch = subscribe ?? (store === appStore ? onStoreChanged : undefined);
  useEffect(() => {
    if (!watch) {
      return undefined;
    }
    return watch(area => {
      if (area === 'inputs' || area === 'profile' || area === 'plan') {
        reload();
      }
    });
  }, [watch, reload]);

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
          setState(s => ({ ...s, current: r.saved, history: [r.saved] }));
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

  const save = useCallback(
    async (
      rule: string,
      splitJson: string,
      reason: PlanChangeReason,
      effectiveFrom: string,
    ): Promise<ChooseResult | null> => {
      try {
        const planId = await store.planId();
        const r = await store.choosePlan({
          planId,
          rule,
          splitJson,
          reason,
          effectiveFrom,
        });
        if ('saved' in r) {
          await reload();
        }
        return r;
      } catch (e) {
        if (e instanceof StoreError) {
          return null;
        }
        throw e;
      }
    },
    [store, reload],
  );

  const change = useCallback(
    (
      splitJson: string,
      rule: Rule,
      when: { kind: 'now' } | { kind: 'from'; day: string; nextMonth: boolean },
    ) =>
      when.kind === 'now'
        ? save(rule.id, splitJson, 'mid_month', isoDate(fixedToday))
        : save(
            rule.id,
            splitJson,
            when.nextMonth ? 'next_month' : 'future_month',
            when.day,
          ),
    [save, fixedToday],
  );

  const cancelScheduled = useCallback(async () => {
    const { current, scheduled } = state;
    if (current === null || scheduled === null) {
      return null;
    }
    return save(
      current.rule,
      withoutMoves(current.splitJson),
      'cancel',
      scheduled.effectiveFrom,
    );
  }, [save, state]);

  const saveDisplayName = useCallback(
    async (name: string | null): Promise<boolean> => {
      const cleaned = name ? name.trim().slice(0, 60) : '';
      const next = cleaned.length > 0 ? cleaned : null;
      try {
        if (typeof store.setDisplayName === 'function') {
          await store.setDisplayName(next);
        }
        setState(s => ({
          ...s,
          profile: s.profile ? { ...s.profile, displayName: next } : s.profile,
        }));
        await reload();
        return true;
      } catch (e) {
        if (e instanceof StoreError) {
          return false;
        }
        throw e;
      }
    },
    [store, reload],
  );

  const value = useMemo<PlanState>(
    () => ({
      ...state,
      today: fixedToday,
      days: daysInMonth(fixedToday),
      math: fixedMath,
      store,
      reload,
      saveDisplayName,
      choose,
      change,
      cancelScheduled,
    }),
    [
      state,
      fixedToday,
      fixedMath,
      store,
      reload,
      saveDisplayName,
      choose,
      change,
      cancelScheduled,
    ],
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

/** The rule a saved version holds; a zero-based plan has id "zero". */
export function versionRule(v: PlanVersion): Rule | null {
  const split = readSplit(v.splitJson);
  if (split === null) {
    return null;
  }
  return split.kind === 'rule' ? split.rule : { id: 'zero' };
}
