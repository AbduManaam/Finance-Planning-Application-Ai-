import { decodeEnvelope, Json } from '../engine/engine';
import type {
  AgeBand,
  ChooseResult,
  Cycle,
  CycleStartResult,
  FixedCost,
  Goal,
  IncomeSource,
  Language,
  MonthCloseResult,
  MonthReview,
  Occupation,
  OnboardingStep,
  PlanChangeReason,
  PlanVersion,
  Profile,
  SaveResult,
  Spend,
  SpendSaveResult,
  StoreArea,
} from './types';

/** The store's native entry point; the TurboModule in the app, a fake in tests. */
export interface StoreTransport {
  call(method: string, request: string): Promise<string>;
}

/**
 * A store failure. `key_unavailable` means the database key is lost: the app
 * must offer restore from backup and never start an empty plan (ADR-0005).
 * `storage` is a disk or database failure that may be retried.
 */
export class StoreError extends Error {
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'StoreError';
  }
}

/**
 * Typed access to the encrypted on-phone database (ADR-0007). Values are
 * stored and returned exactly; nothing here does arithmetic on money.
 */
export class PayPlanStore {
  constructor(private readonly transport: StoreTransport) {}

  // Profile
  profile = (): Promise<Profile | null> => this.run('profile.get');
  setLanguage = (language: Language) =>
    this.run<null>('profile.setLanguage', { language });
  setAppLock = (enabled: boolean) =>
    this.run<null>('profile.setAppLock', { enabled });
  setAboutYou = (ageBand: AgeBand | null, occupation: Occupation | null) =>
    this.run<null>('profile.setAboutYou', { ageBand, occupation });
  setOnboardingStep = (step: OnboardingStep) =>
    this.run<null>('profile.setOnboardingStep', { step });
  setNoFixedCosts = (none: boolean) =>
    this.run<null>('profile.setNoFixedCosts', { none });

  // Incomes, fixed costs and goals
  incomes = (): Promise<IncomeSource[]> => this.run('inputs.incomes');
  saveIncome = (income: IncomeSource): Promise<SaveResult> =>
    this.run('inputs.saveIncome', { income: income as unknown as Json });
  deleteIncome = (id: number) => this.run<null>('inputs.deleteIncome', { id });
  setFixedCostPayer = (id: number) =>
    this.run<null>('inputs.setFixedCostPayer', { id });
  fixedCosts = (): Promise<FixedCost[]> => this.run('inputs.fixedCosts');
  saveFixedCost = (cost: FixedCost): Promise<SaveResult> =>
    this.run('inputs.saveFixedCost', { cost: cost as unknown as Json });
  deleteFixedCost = (id: number) =>
    this.run<null>('inputs.deleteFixedCost', { id });
  goals = (): Promise<Goal[]> => this.run('inputs.goals');
  saveGoal = (goal: Goal): Promise<SaveResult> =>
    this.run('inputs.saveGoal', { goal: goal as unknown as Json });
  saveGoalFirst = (goal: Goal): Promise<SaveResult> =>
    this.run('inputs.saveGoalFirst', { goal: goal as unknown as Json });
  deleteGoal = (id: number) => this.run<null>('inputs.deleteGoal', { id });
  setGoalOrder = (ids: number[]) =>
    this.run<null>('inputs.setGoalOrder', { ids });

  // The plan
  planId = async (): Promise<number> =>
    (await this.run<{ planId: number }>('plan.id')).planId;
  currentPlan = (planId: number): Promise<PlanVersion | null> =>
    this.run('plan.current', { planId });
  planHistory = (planId: number): Promise<PlanVersion[]> =>
    this.run('plan.history', { planId });
  choosePlan = (choice: {
    planId: number;
    rule: string;
    splitJson: string;
    reason: PlanChangeReason;
    effectiveFrom: string;
  }): Promise<ChooseResult> => this.run('plan.choose', choice);

  // Spends (FR-25): stored as given; the engine adds them up.
  spends = (from: string, to: string): Promise<Spend[]> =>
    this.run('ledger.spends', { from, to });
  addSpend = (spend: Spend): Promise<SpendSaveResult> =>
    this.run('ledger.addSpend', { spend: spend as unknown as Json });
  deleteSpend = (id: number) => this.run<null>('ledger.deleteSpend', { id });

  // Plan months (FR-36–FR-38): dates as the engine built them.
  currentCycle = (): Promise<Cycle | null> => this.run('cycle.current');
  startCycle = (cycle: {
    scheduled: string;
    start: string;
    end: string;
    partial: boolean;
  }): Promise<CycleStartResult> => this.run('cycle.start', cycle);
  /** The month before the running one, or before the month paid on `before`. */
  previousCycle = (before?: string): Promise<Cycle | null> =>
    this.run('cycle.previous', before ? { before } : {});

  // Month end (FR-51, FR-52): closed once; amounts come from the engine.
  monthReview = (cycleId: number): Promise<MonthReview | null> =>
    this.run('review.get', { cycleId });
  closeMonth = (
    review: MonthReview,
    goalSavedAfter: number | null,
  ): Promise<MonthCloseResult> =>
    this.run('review.close', {
      review: review as unknown as Json,
      goalSavedAfter,
    });

  private async run<T>(method: string, request: Json = {}): Promise<T> {
    let raw: string;
    try {
      raw = await this.transport.call(method, JSON.stringify(request));
    } catch (e) {
      throw new StoreError('internal', `native call failed: ${String(e)}`);
    }
    const r = decodeEnvelope(raw);
    if (!r.ok) {
      throw new StoreError(r.code, r.message);
    }
    return r.result as T;
  }
}

/** Area names the native side may announce; anything else is ignored. */
export function isStoreArea(value: string): value is StoreArea {
  return (
    value === 'profile' ||
    value === 'inputs' ||
    value === 'plan' ||
    value === 'ledger'
  );
}
