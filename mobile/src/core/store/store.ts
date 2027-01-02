import { decodeEnvelope, Json } from '../engine/engine';
import type {
  AgeBand,
  BalanceSnapshot,
  BonusChoice,
  BucketKind,
  CashWalletData,
  ChooseResult,
  Cycle,
  CycleStartResult,
  DeleteReceiptResult,
  FixedCost,
  Goal,
  GoalCashImpact,
  GoalContribution,
  GoalCycleSummary,
  GoalDeleteResult,
  GoalLedgerResult,
  IncomeSource,
  Language,
  MonthCloseResult,
  MonthReview,
  NewBalanceSnapshot,
  NewReceipt,
  Occupation,
  OnboardingStep,
  PlanChangeReason,
  PlanVersion,
  Profile,
  Receipt,
  ReceiptSaveResult,
  ScanPayment,
  ScanStart,
  SaveResult,
  Spend,
  SmsAccount,
  SmsItem,
  SmsRule,
  SmsSettings,
  SpendSaveResult,
  StoreArea,
  Persona,
  Font,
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
  /** The assistant's reply style (FR-56). */
  setPersona = (persona: Persona) =>
    this.run<null>('profile.setPersona', { persona });
  /** The text font. */
  setFont = (font: Font) => this.run<null>('profile.setFont', { font });
  /** FR-18, D-5: comfortable minimum daily spend in paise. */
  setDailyFloor = (paise: number) =>
    this.run<null>('profile.setDailyFloor', { paise });
  setAboutYou = (ageBand: AgeBand | null, occupation: Occupation | null) =>
    this.run<null>('profile.setAboutYou', { ageBand, occupation });
  setOnboardingStep = (step: OnboardingStep) =>
    this.run<null>('profile.setOnboardingStep', { step });
  setNoFixedCosts = (none: boolean) =>
    this.run<null>('profile.setNoFixedCosts', { none });
  setDisplayName = (displayName: string | null) =>
    this.run<null>('profile.setDisplayName', { displayName });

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
  deleteGoal = (id: number): Promise<GoalDeleteResult> =>
    this.run('inputs.deleteGoal', { id });
  setGoalOrder = (ids: number[]) =>
    this.run<null>('inputs.setGoalOrder', { ids });

  // Authoritative goal savings ledger (Task 04)
  goalContributions = (
    goalId?: number,
    limit?: number,
    cursor?: { beforeEpochMs: number; beforeId: number },
  ): Promise<GoalContribution[]> =>
    this.run('goals.contributions', {
      ...(goalId !== undefined ? { goalId } : {}),
      ...(limit !== undefined ? { limit } : {}),
      ...(cursor !== undefined
        ? { beforeEpochMs: cursor.beforeEpochMs, beforeId: cursor.beforeId }
        : {}),
    });
  currentCycleGoalSaved = (
    goalId?: number,
    cycleId?: number,
  ): Promise<GoalCycleSummary | null> =>
    this.run('goals.currentCycleSaved', {
      ...(goalId !== undefined ? { goalId } : {}),
      ...(cycleId !== undefined ? { cycleId } : {}),
    });
  recordGoalSaving = (input: {
    goalId: number;
    amountPaise: number;
    cycleId?: number | null;
    occurredAtEpochMs?: number | null;
    note?: string | null;
    idempotencyKey?: string | null;
    cashImpact?: GoalCashImpact;
  }): Promise<GoalLedgerResult> =>
    this.run('goals.recordSaving', input as unknown as Json);
  recordGoalWithdrawal = (input: {
    goalId: number;
    amountPaise: number;
    cycleId?: number | null;
    occurredAtEpochMs?: number | null;
    note?: string | null;
    idempotencyKey?: string | null;
    cashImpact?: GoalCashImpact;
  }): Promise<GoalLedgerResult> =>
    this.run('goals.recordWithdrawal', input as unknown as Json);
  reverseGoalContribution = (input: {
    entryId: number;
    note?: string | null;
    idempotencyKey?: string | null;
  }): Promise<GoalLedgerResult> =>
    this.run('goals.reverseContribution', input as unknown as Json);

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
  markSpendIncludedInSnapshot = (id: number, snapshotId: number | null) =>
    this.run<null>('ledger.markSpendIncludedInSnapshot', { id, snapshotId });

  // Plan months (FR-36–FR-40): dates as the engine built them.
  currentCycle = (): Promise<Cycle | null> => this.run('cycle.current');
  startCycle = (cycle: {
    scheduled: string;
    start: string;
    end: string;
    partial: boolean;
    actualIncomePaise?: number | null;
    bonusChoice?: BonusChoice | null;
    coverShortfallFromSavings?: boolean;
    waitingForRest?: boolean;
  }): Promise<CycleStartResult> => this.run('cycle.start', cycle);
  /** Updates this cycle's actual salary, bonus choice or shortfall cover (FR-39, FR-40). */
  updateCycleIncome = (
    id: number,
    actualIncomePaise: number | null,
    bonusChoice: BonusChoice | null,
    coverShortfallFromSavings: boolean,
    waitingForRest?: boolean,
  ): Promise<Cycle> =>
    this.run('cycle.updateIncome', {
      id,
      actualIncomePaise,
      bonusChoice,
      coverShortfallFromSavings,
      ...(waitingForRest !== undefined ? { waitingForRest } : {}),
    });
  cycleSnapshot = (): Promise<BalanceSnapshot | null> =>
    this.run('cycle.snapshot');
  cycleSnapshots = (
    limit = 50,
    cursor?: { beforeEpochMs: number; beforeId: number },
  ): Promise<BalanceSnapshot[]> =>
    this.run('cycle.snapshots', {
      limit,
      ...(cursor !== undefined
        ? { beforeEpochMs: cursor.beforeEpochMs, beforeId: cursor.beforeId }
        : {}),
    });
  saveBalanceSnapshot = (
    snapshot: NewBalanceSnapshot,
  ): Promise<BalanceSnapshot> =>
    this.run('cycle.saveSnapshot', { snapshot: snapshot as unknown as Json });
  clearBalanceSnapshot = (): Promise<{ cleared: boolean }> =>
    this.run('cycle.clearSnapshot');
  markSnapshotBillPaid = (
    billItemId: number,
    settledSpendId?: number | null,
  ): Promise<BalanceSnapshot> =>
    this.run('cycle.markBillPaid', {
      billItemId,
      settledSpendId: settledSpendId ?? null,
    });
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

  // Bank SMS (FR-27–FR-31): only these answers change the plan. A `rejected`
  // StoreError means the item was answered meanwhile (for example from the
  // notification).
  smsSettings = (): Promise<SmsSettings> => this.run('sms.settings');
  setSmsEnabled = (enabled: boolean) =>
    this.run<null>('sms.setEnabled', { enabled });
  smsAskAfter = (day: string) => this.run<null>('sms.askAfter', { day });
  smsWaiting = (): Promise<SmsItem[]> => this.run('sms.waiting');
  smsAnswered = (): Promise<SmsItem[]> => this.run('sms.answered');
  smsUnsorted = (): Promise<SmsItem[]> => this.run('sms.unsorted');
  smsDismissUnsorted = (id: number) =>
    this.run<null>('sms.dismissUnsorted', { id });
  smsMoveToWallet = (id: number) => this.run<null>('sms.moveToWallet', { id });
  cashWallet = (): Promise<CashWalletData> => this.run('sms.cashWallet');
  smsTrack = (
    id: number,
    bucket: { name: string; kind: BucketKind },
    category: string | null,
  ): Promise<{ spendId: number }> =>
    this.run('sms.track', {
      id,
      bucketName: bucket.name,
      bucketKind: bucket.kind,
      category,
    });
  smsDontTrack = (id: number, always: boolean) =>
    this.run<null>('sms.dontTrack', { id, always });
  smsIncome = (id: number, incomeSourceId: number) =>
    this.run<null>('sms.income', { id, incomeSourceId });
  smsNotInPlan = (id: number, always: boolean) =>
    this.run<null>('sms.notInPlan', { id, always });
  smsLater = (id: number) => this.run<null>('sms.later', { id });
  smsApplyMatch = (id: number) => this.run<null>('sms.applyMatch', { id });
  smsUndo = (id: number) => this.run<null>('sms.undo', { id });
  smsAccounts = (): Promise<SmsAccount[]> => this.run('sms.accounts');
  setSmsAccountTracked = (last4: string, tracked: boolean) =>
    this.run<null>('sms.setAccountTracked', { last4, tracked });
  smsRules = (): Promise<SmsRule[]> => this.run('sms.rules');
  deleteSmsRule = (id: number) => this.run<null>('sms.deleteRule', { id });

  // Scan & Pay (FR-68–FR-70): records the hand-off; only the user's "I
  // paid" adds the spend. A `rejected` StoreError means it was answered already.
  scanStart = (start: ScanStart): Promise<SpendSaveResult> =>
    this.run('scan.start', start as unknown as Json);
  scanConfirm = (id: number, paid: boolean): Promise<ScanPayment> =>
    this.run('scan.confirm', { id, paid });
  scanPayments = (
    limit?: number,
    cursor?: { beforeEpochMs: number; beforeId: number },
  ): Promise<ScanPayment[]> =>
    limit === undefined && cursor === undefined
      ? this.run('scan.recent')
      : this.run('scan.recent', {
          ...(limit !== undefined ? { limit } : {}),
          ...(cursor !== undefined
            ? { beforeEpochMs: cursor.beforeEpochMs, beforeId: cursor.beforeId }
            : {}),
        });

  // Account wipe / DPDP deletion (FR-5)
  deleteAllData = (): Promise<boolean> => this.run('account.deleteAll');

  // Bill & receipt photo storage (FR-106, M13)
  receipts = (limit?: number): Promise<Receipt[]> =>
    this.run('receipts.list', limit !== undefined ? { limit } : {});
  searchReceipts = (query: string, limit?: number): Promise<Receipt[]> =>
    this.run(
      'receipts.search',
      limit !== undefined ? { query, limit } : { query },
    );
  receiptsForSpend = (spendId: number): Promise<Receipt[]> =>
    this.run('receipts.forSpend', { spendId });
  saveReceipt = (receipt: NewReceipt): Promise<ReceiptSaveResult> =>
    this.run('receipts.save', { receipt: receipt as unknown as Json });
  deleteReceipt = (id: number): Promise<DeleteReceiptResult> =>
    this.run('receipts.delete', { id });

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
    value === 'ledger' ||
    value === 'sms'
  );
}
