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
  type AgeBand,
  type FixedCost,
  type Font,
  type Goal,
  type IncomeSource,
  type InputProblem,
  type Language,
  type Occupation,
  type OnboardingStep,
  type PayPlanStore,
  type Profile,
  type SaveResult,
} from '../../../core/store';
import { PlanMath } from '../../../domain/plan';

export type {
  AgeBand,
  FixedCost,
  FixedCostPreset,
  Goal,
  GoalPreset,
  IncomeSource,
  IncomeType,
  InputProblem,
  Language,
  Occupation,
} from '../../../core/store';

export interface OnboardingData {
  profile: Profile | null;
  incomes: IncomeSource[];
  fixedCosts: FixedCost[];
  goals: Goal[];
}

/** Problems a save can report, plus our own "couldn't read the amount". */
export type FormProblem = InputProblem | 'AmountInvalid';

export interface Onboarding extends OnboardingData {
  loading: boolean;
  /** Set when the store failed; screens show a retry message. */
  failed: boolean;
  setLanguage(language: Language): Promise<void>;
  /** Saves the text font; the profile shows it once saved. */
  setFont(font: Font): Promise<void>;
  setAboutYou(
    ageBand: AgeBand | null,
    occupation: Occupation | null,
  ): Promise<void>;
  setStep(step: OnboardingStep): Promise<void>;
  saveIncome(income: IncomeSource): Promise<InputProblem[]>;
  deleteIncome(id: number): Promise<void>;
  saveFixedCost(cost: FixedCost): Promise<InputProblem[]>;
  deleteFixedCost(id: number): Promise<void>;
  setNoFixedCosts(none: boolean): Promise<void>;
  saveGoal(goal: Goal): Promise<InputProblem[]>;
  deleteGoal(id: number): Promise<void>;
  /** Saves the goals' priority: the first id is filled first (FR-16). */
  setGoalOrder(ids: number[]): Promise<void>;
  /** 3 × monthly fixed costs from the engine, or null when it can't be worked out yet. */
  emergencyFund: number | null;
  /** Saves the emergency fund as the first goal. */
  addEmergencyFund(name: string): Promise<InputProblem[]>;
  setFixedCostPayer(incomeId: number): Promise<void>;
  /** The engine's monthly set-aside for one cost (FR-12), or null if it can't say. */
  monthlySetAside(
    name: string,
    amountPaise: number,
    repeatMonths: number,
  ): Promise<number | null>;
}

const Context = createContext<Onboarding | null>(null);

const EMPTY: OnboardingData = {
  profile: null,
  incomes: [],
  fixedCosts: [],
  goals: [],
};

/** Loads the user's onboarding inputs from the encrypted store and saves changes. */
export function OnboardingProvider({
  children,
  store = appStore,
  math = new PlanMath(),
}: {
  children: React.ReactNode;
  store?: PayPlanStore;
  math?: PlanMath;
}): React.JSX.Element {
  const [planMath] = useState(math);
  const [emergencyFund, setEmergencyFund] = useState<number | null>(null);
  const [data, setData] = useState<OnboardingData>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    const [profile, incomes, fixedCosts, goals] = await Promise.all([
      store.profile(),
      store.incomes(),
      store.fixedCosts(),
      store.goals(),
    ]);
    setData({ profile, incomes, fixedCosts, goals });
    const base =
      fixedCosts.length > 0 ? await planMath.base(incomes, fixedCosts) : null;
    setEmergencyFund(base && base.ok ? base.value.emergencyFund : null);
  }, [store, planMath]);

  /** Runs a store write, then reloads; a StoreError marks the flow as failed. */
  const guarded = useCallback(
    async <T,>(write: () => Promise<T>, fallback: T): Promise<T> => {
      try {
        const out = await write();
        await reload();
        setFailed(false);
        return out;
      } catch (e) {
        if (e instanceof StoreError) {
          setFailed(true);
          return fallback;
        }
        throw e;
      }
    },
    [reload],
  );

  useEffect(() => {
    let live = true;
    reload()
      .catch(e => {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        if (live) {
          setFailed(true);
        }
      })
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [reload]);

  const problems = (r: SaveResult): InputProblem[] =>
    'problems' in r ? r.problems : [];

  const value = useMemo<Onboarding>(
    () => ({
      ...data,
      loading,
      failed,
      setLanguage: l =>
        guarded(() => store.setLanguage(l), null).then(() => {}),
      setFont: f => guarded(() => store.setFont(f), null).then(() => {}),
      setAboutYou: (a, o) =>
        guarded(() => store.setAboutYou(a, o), null).then(() => {}),
      setStep: step =>
        guarded(() => store.setOnboardingStep(step), null).then(() => {}),
      saveIncome: i => guarded(() => store.saveIncome(i).then(problems), []),
      deleteIncome: id =>
        guarded(() => store.deleteIncome(id), null).then(() => {}),
      saveFixedCost: c =>
        guarded(() => store.saveFixedCost(c).then(problems), []),
      deleteFixedCost: id =>
        guarded(() => store.deleteFixedCost(id), null).then(() => {}),
      setNoFixedCosts: n =>
        guarded(() => store.setNoFixedCosts(n), null).then(() => {}),
      saveGoal: g => guarded(() => store.saveGoal(g).then(problems), []),
      deleteGoal: id =>
        guarded(() => store.deleteGoal(id), null).then(() => {}),
      setGoalOrder: ids =>
        guarded(() => store.setGoalOrder(ids), null).then(() => {}),
      emergencyFund,
      addEmergencyFund: name =>
        emergencyFund === null
          ? Promise.resolve<InputProblem[]>(['AmountNotPositive'])
          : guarded(
              () =>
                store
                  .saveGoalFirst({
                    id: 0,
                    preset: 'emergency_fund',
                    name,
                    targetPaise: emergencyFund,
                    savedPaise: 0,
                    targetYearMonth: null,
                    priority: 1,
                  })
                  .then(problems),
              [],
            ),
      setFixedCostPayer: id =>
        guarded(() => store.setFixedCostPayer(id), null).then(() => {}),
      monthlySetAside: (name, amountPaise, repeatMonths) =>
        planMath.monthlySetAside({ name, amountPaise, repeatMonths }),
    }),
    [data, loading, failed, guarded, store, emergencyFund, planMath],
  );

  return <Context.Provider value={value}>{children}</Context.Provider>;
}

/** The onboarding inputs and actions. Must be used under OnboardingProvider. */
export function useOnboarding(): Onboarding {
  const value = useContext(Context);
  if (value === null) {
    throw new Error('useOnboarding must be used inside OnboardingProvider');
  }
  return value;
}

/**
 * Whether to ask which income pays the fixed costs: only with 2+ incomes and
 * at least one fixed cost. (The per-income plan question is hidden in v1, FR-9.)
 */
export function needsPayerStep(
  incomes: IncomeSource[],
  fixedCosts: FixedCost[],
): boolean {
  return incomes.length >= 2 && fixedCosts.length > 0;
}
