import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText, formatRupees } from '../../../ui';
import type { PlanError } from '../hooks/usePlan';

/** Why there is no plan to show, in words. */
export function PlanProblem({
  error,
}: {
  error: PlanError;
}): React.JSX.Element {
  const s = useStrings();
  const text =
    error.kind === 'shortfall'
      ? s.plan.shortfall(formatRupees(error.shortfall))
      : error.kind === 'no_income'
      ? s.plan.noIncome
      : s.plan.engineFailed;
  return (
    <AppText testID="plan-problem" variant="bodyLarge" color="error">
      {text}
    </AppText>
  );
}
