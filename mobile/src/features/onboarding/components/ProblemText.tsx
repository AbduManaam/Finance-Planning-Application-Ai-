import React from 'react';
import { useStrings } from '../../../i18n';
import { AppText } from '../../../ui';
import type { FormProblem } from '../hooks/useOnboarding';

/** The first problem with a form, in the user's language. */
export function ProblemText({
  problems,
}: {
  problems: FormProblem[];
}): React.JSX.Element | null {
  const s = useStrings();
  const first = problems[0];
  if (first === undefined) {
    return null;
  }
  return (
    <AppText
      variant="bodyMedium"
      color="error"
      accessibilityLiveRegion="polite"
    >
      {s.problems[first]}
    </AppText>
  );
}
