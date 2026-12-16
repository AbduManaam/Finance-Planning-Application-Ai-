import type {
  NavigatorScreenParams,
  PartialState,
  NavigationState,
} from '@react-navigation/native';
import type { OtpRequest } from '../features/auth/hooks/useSignIn';
import type { ChosenPlan } from '../features/plan/components/ChooseRule';
import type { PlanChoice } from '../features/plan/hooks/useChangePlan';
import type { DatedGoalCheck } from '../features/plan/hooks/useGoalCheck';
import type {
  NewSpend,
  PaymentMethod,
  Spend,
} from '../features/plan/hooks/useHome';
import type { Afford } from '../features/plan/hooks/usePlan';
import type { TimingChoice } from '../features/plan/screens/ChangeTimingScreen';

/** Every screen the app can show, with its parameters. */
export type Route =
  | { name: 'welcome' }
  | { name: 'signIn' }
  | { name: 'otp'; phone: string; request: OtpRequest }
  | { name: 'language' }
  | { name: 'font' }
  | { name: 'age' }
  | { name: 'occupation' }
  | { name: 'income' }
  | { name: 'fixed' }
  | { name: 'goal' }
  | { name: 'payer' }
  | { name: 'permissions' }
  | { name: 'settings' }
  | { name: 'setupAge' }
  | { name: 'setupOccupation' }
  | { name: 'setupIncome' }
  | { name: 'setupFixed' }
  | { name: 'setupGoal' }
  | { name: 'smsSetup' }
  | { name: 'smsSettings' }
  | { name: 'alerts' }
  | { name: 'floor' }
  | { name: 'ignoredRules' }
  | { name: 'widget' }
  | { name: 'appLock' }
  | { name: 'lockPreview' }
  | { name: 'backup' }
  | { name: 'privacyData' }
  | { name: 'deleteAccount' }
  | { name: 'support' }
  | { name: 'debugScreens' }
  | PlanRoute;

/** The plan screens, which share one PlanProvider. */
export type PlanRoute =
  | { name: 'ruleSetup' }
  | { name: 'rules' }
  | { name: 'ruleDetail'; key: string }
  | { name: 'custom'; shares?: [number, number, number] }
  | { name: 'zero' }
  | { name: 'planReady'; chosen: ChosenPlan }
  | { name: 'changePlan'; choice: PlanChoice; timing?: TimingChoice }
  | { name: 'changeTiming' }
  | { name: 'planOverview' }
  | { name: 'planHistory' }
  | { name: 'monthEnd' }
  | { name: 'smsReview' }
  | { name: 'ask' }
  | { name: 'affordResult'; pricePaise: number; afford: Afford }
  | { name: 'scanPay' }
  | { name: 'scanCheck' }
  | {
      name: 'receipts';
      spendId?: number;
      prefillTitle?: string;
      prefillAmountPaise?: number;
      prefillCategory?: string | null;
    }
  | { name: 'insights' }
  | { name: 'forecast' }
  | { name: 'subscriptions' }
  | { name: 'activity' }
  | { name: 'transactionDetail'; spend: Spend }
  | {
      name: 'addExpense';
      initialAmountPaise?: number | null;
      initialNote?: string | null;
      initialCategory?: string | null;
      initialMethod?: PaymentMethod | null;
    }
  | { name: 'voiceEntry' }
  | { name: 'expenseConfirm'; spend: NewSpend; preview: Afford | null }
  | { name: 'calendar' }
  | { name: 'bills' }
  | { name: 'streak' }
  | { name: 'goalsOverview' }
  | { name: 'goalDetail'; goalId?: number }
  | { name: 'goalCheck' }
  | { name: 'goalPreview'; check?: DatedGoalCheck | null }
  | { name: 'moreTools' }
  | { name: 'reports' }
  | { name: 'reportDetail'; monthLabel?: string }
  | { name: 'splitBills' }
  | { name: 'packs' }
  | { name: 'packDetail' }
  | { name: 'packBudget' }
  | { name: 'packPayments' }
  | { name: 'packVendors' }
  | { name: 'packContributions' }
  | { name: 'packChecklist' }
  | { name: 'packWhatIf' }
  | { name: 'pricing' }
  | { name: 'plusDetails' }
  | { name: 'quickAsk' }
  | { name: 'home' };

export type OnboardingStepName =
  | 'about_you'
  | 'income'
  | 'fixed_costs'
  | 'goals'
  | 'done';

/** Where a returning user lands: Home once a plan is saved, else the saved step. */
export function resumeStack(
  step: OnboardingStepName | null,
  hasPlan = false,
): Route[] {
  const base: Route[] = [{ name: 'language' }, { name: 'font' }];
  switch (step) {
    case null:
      return [{ name: 'signIn' }];
    case 'about_you':
      return [...base, { name: 'age' }];
    case 'income':
      return [
        ...base,
        { name: 'age' },
        { name: 'occupation' },
        { name: 'income' },
      ];
    case 'fixed_costs':
      return [
        ...base,
        { name: 'age' },
        { name: 'occupation' },
        { name: 'income' },
        { name: 'fixed' },
      ];
    case 'goals':
      return [
        ...base,
        { name: 'age' },
        { name: 'occupation' },
        { name: 'income' },
        { name: 'fixed' },
        { name: 'goal' },
      ];
    case 'done':
      return hasPlan ? [{ name: 'home' }] : [{ name: 'rules' }];
  }
}

/** The plan screens' own stack, inside the root stack's `plan` screen. */
export type PlanStackParamList = {
  [R in PlanRoute as R['name']]: Omit<R, 'name'> extends Record<string, never>
    ? undefined
    : Record<string, never> extends Omit<R, 'name'>
    ? Omit<R, 'name'> | undefined
    : Omit<R, 'name'>;
};

/** The root stack: onboarding screens, then the plan screens as one entry. */
export type RootStackParamList = {
  [R in Exclude<Route, PlanRoute> as R['name']]: Omit<R, 'name'> extends Record<
    string,
    never
  >
    ? undefined
    : Omit<R, 'name'>;
} & { plan: NavigatorScreenParams<PlanStackParamList> | undefined };

const PLAN_ROUTES: ReadonlySet<string> = new Set<PlanRoute['name']>([
  'ruleSetup',
  'rules',
  'ruleDetail',
  'custom',
  'zero',
  'planReady',
  'changePlan',
  'changeTiming',
  'planOverview',
  'planHistory',
  'monthEnd',
  'smsReview',
  'ask',
  'affordResult',
  'scanPay',
  'scanCheck',
  'receipts',
  'insights',
  'forecast',
  'subscriptions',
  'activity',
  'transactionDetail',
  'addExpense',
  'voiceEntry',
  'expenseConfirm',
  'calendar',
  'bills',
  'streak',
  'goalsOverview',
  'goalDetail',
  'goalCheck',
  'goalPreview',
  'moreTools',
  'reports',
  'reportDetail',
  'splitBills',
  'packs',
  'packDetail',
  'packBudget',
  'packPayments',
  'packVendors',
  'packContributions',
  'packChecklist',
  'packWhatIf',
  'pricing',
  'plusDetails',
  'quickAsk',
  'home',
]);

function isPlanRoute(route: Route): route is PlanRoute {
  return PLAN_ROUTES.has(route.name);
}

function entry(route: Route): { name: string; params?: object } {
  const { name, ...params } = route;
  return Object.keys(params).length > 0 ? { name, params } : { name };
}

/**
 * React Navigation's starting state for a saved stack. Consecutive plan
 * screens become one `plan` entry holding their own stack, so they share one
 * PlanProvider.
 */
export function navigationState(
  stack: Route[],
): PartialState<NavigationState<RootStackParamList>> {
  const routes: { name: string; params?: object; state?: object }[] = [];
  for (const route of stack) {
    if (!isPlanRoute(route)) {
      routes.push(entry(route));
      continue;
    }
    const last = routes[routes.length - 1];
    if (last?.name === 'plan' && last.state) {
      (last.state as { routes: object[] }).routes.push(entry(route));
    } else {
      routes.push({ name: 'plan', state: { routes: [entry(route)] } });
    }
  }
  for (const r of routes) {
    if (r.state) {
      const inner = r.state as { routes: object[]; index?: number };
      inner.index = inner.routes.length - 1;
    }
  }
  return {
    index: routes.length - 1,
    routes,
  } as PartialState<NavigationState<RootStackParamList>>;
}
