/**
 * In-memory stand-in for the native PayPlanStore, for screen tests. It keeps
 * the same JSON envelope and a few of the native validations.
 */
import type { StoreTransport } from '../core/store';
import type {
  BalanceSnapshot,
  FixedCost,
  Goal,
  GoalContribution,
  GoalContributionSource,
  GoalContributionType,
  GoalLedgerResult,
  IncomeSource,
  Cycle,
  MonthReview,
  NewBalanceSnapshot,
  Profile,
  ScanPayment,
  SnapshotBillItem,
  Spend,
} from '../core/store/types';

interface Seed {
  profile: Profile;
  incomes: IncomeSource[];
  fixedCosts: FixedCost[];
  goals: Goal[];
  goalContributions?: GoalContribution[];
  plans?: SavedPlan[];
  spends?: Spend[];
  cycles?: Cycle[];
  snapshots?: BalanceSnapshot[];
  scanPayments?: ScanPayment[];
  reviews?: MonthReview[];
}

interface SavedPlan {
  rule: string;
  splitJson: string;
  reason: string;
  effectiveFrom: string;
}

/** Arjun from CLAUDE.md: salary ₹45,000; Rent, EMI, Bills; Emergency fund then Manali. */
export const ARJUN: Seed = {
  profile: {
    language: 'en',
    persona: 'pro',
    dailyFloorPaise: 20000,
    appLockEnabled: false,
    ageBand: '25_34',
    occupation: 'first_job',
    onboardingStep: 'done',
    noFixedCosts: false,
    planPerSource: false,
    font: 'system',
  },
  incomes: [
    {
      id: 1,
      type: 'salary',
      name: 'Salary',
      amountPaise: 4500000,
      frequency: 'monthly',
      payDay: 1,
      minimumPaise: null,
      paysFixedCosts: true,
    },
  ],
  fixedCosts: [
    {
      id: 2,
      preset: 'rent',
      name: 'Rent',
      amountPaise: 1200000,
      dueDay: 5,
      repeatMonths: 1,
      paidFromIncomeId: null,
      endsOnEpochDay: null,
    },
    {
      id: 3,
      preset: 'emi',
      name: 'EMI',
      amountPaise: 400000,
      dueDay: 10,
      repeatMonths: 1,
      paidFromIncomeId: null,
      endsOnEpochDay: null,
    },
    {
      id: 4,
      preset: 'bills',
      name: 'Bills',
      amountPaise: 200000,
      dueDay: 15,
      repeatMonths: 1,
      paidFromIncomeId: null,
      endsOnEpochDay: null,
    },
  ],
  goals: [
    {
      id: 5,
      preset: 'emergency_fund',
      name: 'Emergency fund',
      targetPaise: 5400000,
      savedPaise: 0,
      targetYearMonth: null,
      priority: 1,
    },
    {
      id: 6,
      preset: 'trip',
      name: 'Manali trip',
      targetPaise: 4000000,
      savedPaise: 0,
      targetYearMonth: 202706,
      priority: 2,
    },
  ],
};

export function fakeStoreTransport(seed: Partial<Seed> = {}) {
  let profile: Profile | null = seed.profile ?? null;
  let incomes: IncomeSource[] = seed.incomes ?? [];
  let fixedCosts: FixedCost[] = seed.fixedCosts ?? [];
  let goals: Goal[] = (seed.goals ?? []).map(g => ({
    ...g,
    status: g.status ?? 'active',
  }));
  let plans: SavedPlan[] = seed.plans ?? [];
  let spends: Spend[] = seed.spends ?? [];
  let cycles: Cycle[] = seed.cycles ?? [];
  let snapshots: BalanceSnapshot[] = seed.snapshots ?? [];
  let scanPayments: ScanPayment[] = seed.scanPayments ?? [];
  let reviews: MonthReview[] = seed.reviews ?? [];
  const latestCycle = () =>
    cycles.reduce<Cycle | null>(
      (a, c) => (a === null || c.scheduled > a.scheduled ? c : a),
      null,
    );
  let nextId = 100;
  let goalContributions: GoalContribution[] =
    seed.goalContributions ??
    goals
      .filter(g => g.savedPaise > 0)
      .map(g => ({
        id: nextId++,
        goalId: g.id,
        goalName: g.name,
        cycleId: null,
        type: 'opening' as GoalContributionType,
        source: 'onboarding' as GoalContributionSource,
        deltaPaise: g.savedPaise,
        balanceAfterPaise: g.savedPaise,
        occurredOn: '2026-11-15',
        occurredAtEpochMs: 1763164800000,
        recordedOn: '2026-11-15',
        recordedAtEpochMs: 1763164800000,
        note: null,
        sourceRef: `goal:${g.id}`,
        reversedEntryId: null,
      }));
  const idempotencyKeys = new Map<string, number>();

  const activeGoals = () => goals.filter(g => g.status !== 'archived');

  const recordGoalDelta = (
    goalId: number,
    amountPaise: number,
    withdrawal: boolean,
    opts: {
      cycleId?: number | null;
      occurredAtEpochMs?: number | null;
      note?: string | null;
      idempotencyKey?: string | null;
      typeOverride?: GoalContributionType;
      sourceOverride?: GoalContributionSource;
      sourceRef?: string | null;
    } = {},
  ): GoalLedgerResult => {
    const key = opts.idempotencyKey?.trim() || null;
    const type: GoalContributionType =
      opts.typeOverride ?? (withdrawal ? 'withdrawal' : 'contribution');
    const source: GoalContributionSource = opts.sourceOverride ?? 'manual';
    if (amountPaise <= 0) return { problem: 'AmountNotPositive' };
    if (amountPaise > 1_000_000_000_000) return { problem: 'AmountTooLarge' };
    const cleanNote = opts.note?.trim() || null;
    if (cleanNote && cleanNote.length > 160) return { problem: 'NoteTooLong' };
    const delta = withdrawal ? -amountPaise : amountPaise;

    if (key && idempotencyKeys.has(key)) {
      const existing = goalContributions.find(
        e => e.id === idempotencyKeys.get(key),
      )!;
      if (
        existing.goalId !== goalId ||
        existing.type !== type ||
        existing.deltaPaise !== delta
      ) {
        return { problem: 'IdempotencyConflict' };
      }
      const g = goals.find(x => x.id === goalId)!;
      return { duplicate: existing, goal: g };
    }
    const goal = goals.find(g => g.id === goalId);
    if (!goal) return { problem: 'GoalNotFound' };
    if (goal.status === 'archived') return { problem: 'GoalArchived' };

    const after = goal.savedPaise + delta;
    if (after < 0) return { problem: 'InsufficientSaved' };
    if (after > goal.targetPaise) return { problem: 'SavedAboveTarget' };

    const updated = { ...goal, savedPaise: after };
    goals = goals.map(g => (g.id === goal.id ? updated : g));
    const entry: GoalContribution = {
      id: nextId++,
      goalId: goal.id,
      goalName: goal.name,
      cycleId: opts.cycleId ?? latestCycle()?.id ?? null,
      type,
      source,
      deltaPaise: delta,
      balanceAfterPaise: after,
      occurredOn: '2026-12-10',
      occurredAtEpochMs: opts.occurredAtEpochMs ?? 1765324800000,
      recordedOn: '2026-12-10',
      recordedAtEpochMs: 1765324800000,
      note: cleanNote,
      sourceRef: opts.sourceRef ?? null,
      reversedEntryId: null,
    };
    goalContributions = [...goalContributions, entry];
    if (key) idempotencyKeys.set(key, entry.id);
    return { recorded: entry, goal: updated };
  };

  const ensureProfile = (): Profile => {
    profile ??= {
      language: 'en',
      persona: 'pro',
      dailyFloorPaise: 20000,
      appLockEnabled: false,
      ageBand: null,
      occupation: null,
      onboardingStep: 'about_you',
      noFixedCosts: false,
      planPerSource: false,
      font: 'system',
    };
    return profile;
  };

  const handlers: Record<string, (r: any) => unknown> = {
    'profile.get': () => profile,
    'profile.setLanguage': r => {
      ensureProfile().language = r.language;
    },
    'profile.setPersona': r => {
      ensureProfile().persona = r.persona;
    },
    'profile.setFont': r => {
      ensureProfile().font = r.font;
    },
    'profile.setDailyFloor': r => {
      ensureProfile().dailyFloorPaise = r.paise;
    },
    'profile.setAboutYou': r => {
      const p = ensureProfile();
      p.ageBand = r.ageBand;
      p.occupation = r.occupation;
    },
    'profile.setOnboardingStep': r => {
      ensureProfile().onboardingStep = r.step;
    },
    'profile.setNoFixedCosts': r => {
      ensureProfile().noFixedCosts = r.none;
    },
    'profile.setDisplayName': r => {
      const cleaned =
        typeof r.displayName === 'string' && r.displayName.trim().length > 0
          ? r.displayName.trim().slice(0, 60)
          : null;
      ensureProfile().displayName = cleaned;
    },
    'inputs.incomes': () => incomes,
    'inputs.saveIncome': r => {
      const problems = [];
      if (r.income.amountPaise <= 0) {
        problems.push('AmountNotPositive');
      }
      if (r.income.frequency === 'monthly' && r.income.payDay === null) {
        problems.push('PayDayMissing');
      }
      if (problems.length) {
        return { problems };
      }
      if (r.income.id !== 0) {
        incomes = incomes.map(i => (i.id === r.income.id ? r.income : i));
        return { id: r.income.id };
      }
      const id = nextId++;
      incomes = [...incomes, { ...r.income, id }];
      return { id };
    },
    'inputs.deleteIncome': r => {
      incomes = incomes.filter(i => i.id !== r.id);
    },
    'inputs.setFixedCostPayer': r => {
      incomes = incomes.map(i => ({
        ...i,
        paysFixedCosts: i.id === r.id,
      }));
    },
    'inputs.fixedCosts': () => fixedCosts,
    'inputs.saveFixedCost': r => {
      if (r.cost.name === '') {
        return { problems: ['NameMissing'] };
      }
      if (r.cost.id !== 0) {
        fixedCosts = fixedCosts.map(c => (c.id === r.cost.id ? r.cost : c));
        return { id: r.cost.id };
      }
      const id = nextId++;
      fixedCosts = [...fixedCosts, { ...r.cost, id }];
      return { id };
    },
    'inputs.deleteFixedCost': r => {
      fixedCosts = fixedCosts.filter(c => c.id !== r.id);
    },
    'inputs.goals': () => activeGoals(),
    'inputs.saveGoalFirst': r => {
      const id = nextId++;
      const created: Goal = {
        ...r.goal,
        id,
        priority: 1,
        status: 'active',
      };
      goals = [
        created,
        ...goals.map(g =>
          g.status === 'archived' ? g : { ...g, priority: g.priority + 1 },
        ),
      ];
      if (created.savedPaise > 0) {
        goalContributions = [
          ...goalContributions,
          {
            id: nextId++,
            goalId: id,
            goalName: created.name,
            cycleId: null,
            type: 'opening',
            source: 'onboarding',
            deltaPaise: created.savedPaise,
            balanceAfterPaise: created.savedPaise,
            occurredOn: '2026-12-10',
            occurredAtEpochMs: 1765324800000,
            recordedOn: '2026-12-10',
            recordedAtEpochMs: 1765324800000,
            note: null,
            sourceRef: `goal:${id}`,
            reversedEntryId: null,
          },
        ];
      }
      return { id };
    },
    'plan.id': () => ({ planId: 1 }),
    'plan.current': () =>
      plans.length === 0
        ? null
        : {
            id: plans.length,
            planId: 1,
            ...plans[plans.length - 1],
            createdAtEpochMs: 0,
          },
    'plan.history': () =>
      plans.map((p, i) => ({
        id: i + 1,
        planId: 1,
        ...p,
        createdAtEpochMs: i,
      })),
    'plan.choose': r => {
      plans = [
        ...plans,
        {
          rule: r.rule,
          splitJson: r.splitJson,
          reason: r.reason,
          effectiveFrom: r.effectiveFrom,
        },
      ];
      return {
        saved: {
          id: plans.length,
          planId: 1,
          ...plans[plans.length - 1],
          createdAtEpochMs: 0,
        },
      };
    },
    'inputs.saveGoal': r => {
      if (r.goal.id === 0) {
        if (r.goal.savedPaise < 0) return { problems: ['SavedNegative'] };
        if (r.goal.savedPaise > r.goal.targetPaise) {
          return { problems: ['SavedAboveTarget'] };
        }
        const id = nextId++;
        const created: Goal = { ...r.goal, id, status: 'active' };
        goals = [...goals, created];
        if (created.savedPaise > 0) {
          goalContributions = [
            ...goalContributions,
            {
              id: nextId++,
              goalId: id,
              goalName: created.name,
              cycleId: null,
              type: 'opening',
              source: 'onboarding',
              deltaPaise: created.savedPaise,
              balanceAfterPaise: created.savedPaise,
              occurredOn: '2026-12-10',
              occurredAtEpochMs: 1765324800000,
              recordedOn: '2026-12-10',
              recordedAtEpochMs: 1765324800000,
              note: null,
              sourceRef: `goal:${id}`,
              reversedEntryId: null,
            },
          ];
        }
        return { id };
      }
      const existing = goals.find(g => g.id === r.goal.id);
      if (existing && existing.status === 'archived') {
        return { problems: ['GoalArchived'] };
      }
      const preservedSaved = existing ? existing.savedPaise : r.goal.savedPaise;
      if (preservedSaved > r.goal.targetPaise) {
        return { problems: ['SavedAboveTarget'] };
      }
      goals = goals.map(g =>
        g.id === r.goal.id
          ? {
              ...r.goal,
              savedPaise: preservedSaved,
              status: existing?.status ?? 'active',
            }
          : g,
      );
      return { id: r.goal.id };
    },
    'inputs.deleteGoal': r => {
      const existing = goals.find(g => g.id === r.id);
      if (!existing) return { outcome: 'not_found' };
      const hasHistory =
        existing.savedPaise > 0 ||
        goalContributions.some(c => c.goalId === r.id) ||
        reviews.some(v => v.goalId === r.id);
      if (hasHistory) {
        goals = goals.map(g =>
          g.id === r.id ? { ...g, status: 'archived' } : g,
        );
        return { outcome: 'archived' };
      }
      goals = goals.filter(g => g.id !== r.id);
      return { outcome: 'deleted' };
    },
    'goals.contributions': (r: {
      goalId?: number;
      limit?: number;
      beforeEpochMs?: number;
      beforeId?: number;
    }) => {
      const limit = r.limit ?? 100;
      return [...goalContributions]
        .filter(
          c =>
            (r.goalId === undefined || c.goalId === r.goalId) &&
            (r.beforeEpochMs === undefined ||
              r.beforeId === undefined ||
              c.recordedAtEpochMs < r.beforeEpochMs ||
              (c.recordedAtEpochMs === r.beforeEpochMs && c.id < r.beforeId)),
        )
        .sort((a, b) =>
          b.recordedAtEpochMs === a.recordedAtEpochMs
            ? b.id - a.id
            : b.recordedAtEpochMs - a.recordedAtEpochMs,
        )
        .slice(0, limit);
    },
    'goals.currentCycleSaved': r => {
      const cId = r.cycleId ?? latestCycle()?.id ?? null;
      if (cId === null) return null;
      const entries = goalContributions.filter(
        c =>
          c.cycleId === cId &&
          (r.goalId === undefined || c.goalId === r.goalId),
      );
      return {
        cycleId: cId,
        goalId: r.goalId ?? null,
        netPaise: entries.reduce((acc, e) => acc + e.deltaPaise, 0),
        contributedPaise: entries
          .filter(e => e.deltaPaise > 0)
          .reduce((acc, e) => acc + e.deltaPaise, 0),
        withdrawnPaise: entries
          .filter(e => e.deltaPaise < 0)
          .reduce((acc, e) => acc - e.deltaPaise, 0),
      };
    },
    'goals.recordSaving': r =>
      recordGoalDelta(r.goalId, r.amountPaise, false, {
        cycleId: r.cycleId,
        occurredAtEpochMs: r.occurredAtEpochMs,
        note: r.note,
        idempotencyKey: r.idempotencyKey,
      }),
    'goals.recordWithdrawal': r =>
      recordGoalDelta(r.goalId, r.amountPaise, true, {
        cycleId: r.cycleId,
        occurredAtEpochMs: r.occurredAtEpochMs,
        note: r.note,
        idempotencyKey: r.idempotencyKey,
      }),
    'goals.reverseContribution': r => {
      const key = r.idempotencyKey?.trim() || null;
      if (key && idempotencyKeys.has(key)) {
        const prev = goalContributions.find(
          e => e.id === idempotencyKeys.get(key),
        )!;
        if (prev.reversedEntryId !== r.entryId || prev.type !== 'correction') {
          return { problem: 'IdempotencyConflict' };
        }
        return {
          duplicate: prev,
          goal: goals.find(g => g.id === prev.goalId)!,
        };
      }
      const target = goalContributions.find(c => c.id === r.entryId);
      if (!target) return { problem: 'EntryNotFound' };
      if (
        target.source === 'reversal' ||
        goalContributions.some(c => c.reversedEntryId === r.entryId)
      ) {
        return { problem: 'AlreadyReversed' };
      }
      const goal = goals.find(g => g.id === target.goalId);
      if (!goal) return { problem: 'GoalNotFound' };
      if (goal.status === 'archived') return { problem: 'GoalArchived' };
      const after = goal.savedPaise - target.deltaPaise;
      if (after < 0) return { problem: 'InsufficientSaved' };
      if (after > goal.targetPaise) return { problem: 'SavedAboveTarget' };
      const updated = { ...goal, savedPaise: after };
      goals = goals.map(g => (g.id === goal.id ? updated : g));
      const revEntry: GoalContribution = {
        id: nextId++,
        goalId: goal.id,
        goalName: goal.name,
        cycleId: latestCycle()?.id ?? target.cycleId,
        type: 'correction',
        source: 'reversal',
        deltaPaise: -target.deltaPaise,
        balanceAfterPaise: after,
        occurredOn: '2026-12-10',
        occurredAtEpochMs: 1765324800000,
        recordedOn: '2026-12-10',
        recordedAtEpochMs: 1765324800000,
        note: r.note?.trim() || null,
        sourceRef: `entry:${target.id}`,
        reversedEntryId: target.id,
      };
      goalContributions = [...goalContributions, revEntry];
      if (key) idempotencyKeys.set(key, revEntry.id);
      return { recorded: revEntry, goal: updated };
    },
    'cycle.current': () => latestCycle(),
    'cycle.start': r => {
      const running = latestCycle();
      if (running !== null && running.scheduled >= r.scheduled) {
        return { alreadyStarted: running };
      }
      if (running !== null && running.end >= r.start) {
        const [y, m, d] = r.start.split('-').map(Number);
        const before = new Date(Date.UTC(y, m - 1, d - 1));
        running.end = before.toISOString().slice(0, 10);
      }
      const cycle: Cycle = {
        ...r,
        actualIncomePaise: r.actualIncomePaise ?? null,
        bonusChoice: r.bonusChoice ?? null,
        coverShortfallFromSavings: r.coverShortfallFromSavings ?? false,
        waitingForRest: r.waitingForRest ?? false,
        cycleState: r.waitingForRest
          ? 'partial_waiting'
          : snapshots.some(s => s.status === 'active' && s.cycleId === null)
          ? 'active_funded'
          : 'active_estimated',
        id: nextId++,
      };
      snapshots = snapshots.map(s => {
        if (s.status !== 'active') return s;
        if (s.cycleId === null) return { ...s, cycleId: cycle.id };
        return { ...s, status: 'expired' };
      });
      cycles = [...cycles, cycle];
      return { started: cycle };
    },
    'cycle.updateIncome': r => {
      const target = cycles.find(c => c.id === r.id);
      if (!target) {
        throw new Error(`no such cycle ${r.id}`);
      }
      const waiting = Boolean(r.waitingForRest);
      const hasActiveSnap = snapshots.some(
        s =>
          s.status === 'active' && (s.cycleId === null || s.cycleId === r.id),
      );
      const updated: Cycle = {
        ...target,
        actualIncomePaise: r.actualIncomePaise ?? null,
        bonusChoice: r.bonusChoice ?? null,
        coverShortfallFromSavings: r.coverShortfallFromSavings ?? false,
        waitingForRest: waiting,
        cycleState: waiting
          ? 'partial_waiting'
          : hasActiveSnap
          ? 'active_funded'
          : 'active_estimated',
      };
      cycles = cycles.map(c => (c.id === r.id ? updated : c));
      return updated;
    },
    'cycle.snapshot': () => {
      const active =
        [...snapshots].reverse().find(s => s.status === 'active') ?? null;
      if (!active) return null;
      const cur = latestCycle();
      if (
        active.cycleId !== null &&
        cur !== null &&
        active.cycleId !== cur.id
      ) {
        return null;
      }
      return active;
    },
    'cycle.snapshots': (r: {
      limit?: number;
      beforeEpochMs?: number;
      beforeId?: number;
    }) =>
      [...snapshots]
        .filter(
          s =>
            r?.beforeEpochMs === undefined ||
            r?.beforeId === undefined ||
            s.asOfEpochMs < r.beforeEpochMs ||
            (s.asOfEpochMs === r.beforeEpochMs && s.id < r.beforeId),
        )
        .sort((a, b) =>
          b.asOfEpochMs === a.asOfEpochMs
            ? b.id - a.id
            : b.asOfEpochMs - a.asOfEpochMs,
        )
        .slice(0, r?.limit ?? 50),
    'scan.recent': (r: {
      limit?: number;
      beforeEpochMs?: number;
      beforeId?: number;
    }) =>
      [...scanPayments]
        .filter(
          s =>
            r?.beforeEpochMs === undefined ||
            r?.beforeId === undefined ||
            s.handedOffAtEpochMs < r.beforeEpochMs ||
            (s.handedOffAtEpochMs === r.beforeEpochMs && s.id < r.beforeId),
        )
        .sort((a, b) =>
          b.handedOffAtEpochMs === a.handedOffAtEpochMs
            ? b.id - a.id
            : b.handedOffAtEpochMs - a.handedOffAtEpochMs,
        )
        .slice(0, r?.limit ?? 50),
    'cycle.saveSnapshot': (r: { snapshot: NewBalanceSnapshot }) => {
      const s = r.snapshot;
      if (s.reportedBalancePaise < 0) {
        throw new Error('reportedBalancePaise cannot be negative');
      }
      const prev =
        [...snapshots].reverse().find(x => x.status === 'active') ?? null;
      snapshots = snapshots.map(x =>
        x.status === 'active' ? { ...x, status: 'superseded' } : x,
      );
      const id = nextId++;
      const cycleId = s.cycleId ?? latestCycle()?.id ?? null;
      const billItems: SnapshotBillItem[] = (s.billItems ?? []).map(item => ({
        id: nextId++,
        snapshotId: id,
        fixedCostId: item.fixedCostId ?? null,
        nameSnapshot: item.nameSnapshot,
        dueAmountPaise: item.dueAmountPaise,
        status: item.status,
        settledSpendId: null,
        updatedAtEpochMs: s.asOfEpochMs ?? 1765324800000,
      }));
      const created: BalanceSnapshot = {
        id,
        cycleId,
        status: 'active',
        supersedesSnapshotId: prev?.id ?? null,
        scope: s.scope ?? 'bank_plus_cash',
        reportedBalancePaise: s.reportedBalancePaise,
        asOfEpochMs: s.asOfEpochMs ?? 1765324800000,
        asOfDate: s.asOfDate ?? '2026-12-10',
        incomeState: s.incomeState ?? 'received',
        billsState: s.billsState ?? 'all_paid',
        unpaidBillsIncludedPaise: s.unpaidBillsIncludedPaise ?? 0,
        periodicReservesIncludedPaise: s.periodicReservesIncludedPaise ?? 0,
        savedInScopePaise: s.savedInScopePaise ?? 0,
        cycleGoalCommitmentState: s.cycleGoalCommitmentState ?? 'included',
        plannedGoalCommitmentPaise: s.plannedGoalCommitmentPaise ?? null,
        source: s.source ?? 'refresh',
        note: s.note ?? null,
        createdAtEpochMs: 1765324800000,
        billItems,
      };
      snapshots = [...snapshots, created];
      return created;
    },
    'cycle.clearSnapshot': () => {
      const had = snapshots.some(s => s.status === 'active');
      snapshots = snapshots.map(s =>
        s.status === 'active' ? { ...s, status: 'cleared' } : s,
      );
      return { cleared: had };
    },
    'cycle.markBillPaid': (r: {
      billItemId: number;
      settledSpendId?: number | null;
    }) => {
      let updatedSnap: BalanceSnapshot | null = null;
      snapshots = snapshots.map(s => {
        const hit = s.billItems.find(b => b.id === r.billItemId);
        if (!hit) return s;
        const nextItems = s.billItems.map(b =>
          b.id === r.billItemId
            ? {
                ...b,
                status: 'paid_after_snapshot' as const,
                settledSpendId: r.settledSpendId ?? null,
              }
            : b,
        );
        updatedSnap = {
          ...s,
          unpaidBillsIncludedPaise: Math.max(
            0,
            s.unpaidBillsIncludedPaise - hit.dueAmountPaise,
          ),
          billItems: nextItems,
        };
        return updatedSnap;
      });
      if (!updatedSnap) throw new Error('no such bill item');
      return updatedSnap;
    },
    'ledger.markSpendIncludedInSnapshot': (r: {
      id: number;
      snapshotId: number | null;
    }) => {
      spends = spends.map(sp =>
        sp.id === r.id ? { ...sp, includedInSnapshotId: r.snapshotId } : sp,
      );
      return null;
    },
    'cycle.previous': r => {
      const before = r.before ?? latestCycle()?.scheduled ?? '';
      return (
        [...cycles]
          .filter(c => c.scheduled < before)
          .sort((a, b) => (a.scheduled < b.scheduled ? 1 : -1))[0] ?? null
      );
    },
    'review.get': r => reviews.find(v => v.cycleId === r.cycleId) ?? null,
    'review.close': r => {
      const existing = reviews.find(v => v.cycleId === r.review.cycleId);
      if (existing) {
        return { alreadyClosed: existing };
      }
      const shouldCredit =
        Boolean(r.review.rolloverConfirmed) &&
        r.review.rolloverTo === 'save' &&
        r.review.toSavePaise > 0 &&
        r.review.goalId !== null;
      if (shouldCredit) {
        const res = recordGoalDelta(
          r.review.goalId,
          r.review.toSavePaise,
          false,
          {
            cycleId: r.review.cycleId,
            typeOverride: 'rollover',
            sourceOverride: 'month_end',
            idempotencyKey: `rollover_cycle_${r.review.cycleId}`,
            sourceRef: `cycle:${r.review.cycleId}`,
          },
        );
        if ('problem' in res) {
          return { rejected: res.problem };
        }
      }
      const savedReview: MonthReview = {
        ...r.review,
        goalId: shouldCredit ? r.review.goalId : null,
        rolloverConfirmed: shouldCredit,
      };
      reviews = [...reviews, savedReview];
      return { closed: savedReview };
    },
    'ledger.spends': r =>
      spends
        .filter(sp => sp.spentOn >= r.from && sp.spentOn <= r.to)
        .sort((a, b) =>
          a.spentOn === b.spentOn
            ? b.id - a.id
            : a.spentOn < b.spentOn
            ? 1
            : -1,
        ),
    'ledger.addSpend': r => {
      if (r.spend.amountPaise <= 0) {
        return { problems: ['AmountNotPositive'] };
      }
      const id = nextId++;
      spends = [
        ...spends,
        {
          ...r.spend,
          paymentMethod: r.spend.paymentMethod ?? null,
          id,
        },
      ];
      return { id };
    },
    'ledger.deleteSpend': r => {
      spends = spends.filter(sp => sp.id !== r.id);
    },
    'sms.cashWallet': () => ({
      deposits: [],
      cashSpends: [],
      withdrawals: [],
    }),
    'inputs.setGoalOrder': r => {
      goals = (r.ids as number[]).map((id, i) => ({
        ...goals.find(g => g.id === id)!,
        priority: i + 1,
      }));
    },
  };

  const transport: StoreTransport = {
    call: async (method, request) => {
      const handler = handlers[method];
      if (!handler) {
        return JSON.stringify({
          error: { code: 'bad_request', message: method },
        });
      }
      return JSON.stringify({ result: handler(JSON.parse(request)) ?? null });
    },
  };
  return {
    transport,
    get state() {
      return {
        profile,
        incomes,
        fixedCosts,
        goals,
        goalContributions,
        plans,
        spends,
        cycles,
        reviews,
      };
    },
  };
}
