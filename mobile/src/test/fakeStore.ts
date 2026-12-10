/**
 * In-memory stand-in for the native PayPlanStore, for screen tests. It keeps
 * the same JSON envelope and a few of the native validations.
 */
import type { StoreTransport } from '../core/store';
import type {
  FixedCost,
  Goal,
  IncomeSource,
  Profile,
} from '../core/store/types';

export function fakeStoreTransport() {
  let profile: Profile | null = null;
  let incomes: IncomeSource[] = [];
  let fixedCosts: FixedCost[] = [];
  let goals: Goal[] = [];
  let nextId = 1;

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
    };
    return profile;
  };

  const handlers: Record<string, (r: any) => unknown> = {
    'profile.get': () => profile,
    'profile.setLanguage': r => {
      ensureProfile().language = r.language;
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
      const id = nextId++;
      fixedCosts = [...fixedCosts, { ...r.cost, id }];
      return { id };
    },
    'inputs.deleteFixedCost': r => {
      fixedCosts = fixedCosts.filter(c => c.id !== r.id);
    },
    'inputs.goals': () => goals,
    'inputs.saveGoal': r => {
      const id = nextId++;
      goals = [...goals, { ...r.goal, id }];
      return { id };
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
      return { profile, incomes, fixedCosts, goals };
    },
  };
}
