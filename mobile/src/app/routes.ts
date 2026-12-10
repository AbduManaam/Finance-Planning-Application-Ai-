import type { OtpRequest } from '../features/auth/hooks/useSignIn';
import type { ChosenPlan } from '../features/plan/components/ChooseRule';

/** Every screen the app can show. React Navigation replaces this stack later. */
export type Route =
  | { name: 'signIn' }
  | { name: 'otp'; phone: string; request: OtpRequest }
  | { name: 'language' }
  | { name: 'age' }
  | { name: 'occupation' }
  | { name: 'income' }
  | { name: 'fixed' }
  | { name: 'goal' }
  | { name: 'payer' }
  | PlanRoute;

/** The plan screens, which share one PlanProvider. */
export type PlanRoute =
  | { name: 'rules' }
  | { name: 'ruleDetail'; key: string }
  | { name: 'custom' }
  | { name: 'zero' }
  | { name: 'planReady'; chosen: ChosenPlan }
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
  const base: Route[] = [{ name: 'language' }];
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
