/**
 * In-memory stand-in for the native PayPlanStore, for screen tests. It keeps
 * the same JSON envelope and a few of the native validations.
 */
import type { StoreTransport } from '../core/store';
import type {
  FixedCost,
  Goal,
  IncomeSource,
  Cycle,
  MonthReview,
  Profile,
  Spend,
} from '../core/store/types';

interface Seed {
  profile: Profile;
  incomes: IncomeSource[];
  fixedCosts: FixedCost[];
  goals: Goal[];
  plans?: SavedPlan[];
  spends?: Spend[];
  cycles?: Cycle[];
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
  let goals: Goal[] = seed.goals ?? [];
  let plans: SavedPlan[] = seed.plans ?? [];
  let spends: Spend[] = seed.spends ?? [];
  let cycles: Cycle[] = seed.cycles ?? [];
  let reviews: MonthReview[] = seed.reviews ?? [];
  const latestCycle = () =>
    cycles.reduce<Cycle | null>(
      (a, c) => (a === null || c.scheduled > a.scheduled ? c : a),
      null,
    );
  let nextId = 100;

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
    'inputs.goals': () => goals,
    'inputs.saveGoalFirst': r => {
      const id = nextId++;
      goals = [
        { ...r.goal, id, priority: 1 },
        ...goals.map(g => ({ ...g, priority: g.priority + 1 })),
      ];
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
      if (r.goal.savedPaise > r.goal.targetPaise) {
        return { problems: ['SavedAboveTarget'] };
      }
      if (r.goal.id !== 0) {
        goals = goals.map(g => (g.id === r.goal.id ? r.goal : g));
        return { id: r.goal.id };
      }
      const id = nextId++;
      goals = [...goals, { ...r.goal, id }];
      return { id };
    },
    'inputs.deleteGoal': r => {
      goals = goals.filter(g => g.id !== r.id);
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
        id: nextId++,
      };
      cycles = [...cycles, cycle];
      return { started: cycle };
    },
    'cycle.updateIncome': r => {
      const target = cycles.find(c => c.id === r.id);
      if (!target) {
        throw new Error(`no such cycle ${r.id}`);
      }
      const updated: Cycle = {
        ...target,
        actualIncomePaise: r.actualIncomePaise ?? null,
        bonusChoice: r.bonusChoice ?? null,
        coverShortfallFromSavings: r.coverShortfallFromSavings ?? false,
      };
      cycles = cycles.map(c => (c.id === r.id ? updated : c));
      return updated;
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
      reviews = [...reviews, r.review];
      if (r.review.goalId !== null) {
        goals = goals.map(g =>
          g.id === r.review.goalId ? { ...g, savedPaise: r.goalSavedAfter } : g,
        );
      }
      return { closed: r.review };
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
        plans,
        spends,
        cycles,
        reviews,
      };
    },
  };
}
