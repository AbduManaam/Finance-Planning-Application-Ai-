import React, { useState } from 'react';
import { useStrings } from '../../../i18n';
import { AppText, Button, Dialog } from '../../../ui';
import type { PlanChoice } from '../hooks/useChangePlan';
import {
  usePlan,
  type GoalDate,
  type Period,
  type Rule,
} from '../hooks/usePlan';

/** What the plan-ready screen shows after a choice. */
export interface ChosenPlan {
  name: string;
  spend: Period;
  /** Goal dates this plan gives, in goal priority order; empty if not known. */
  goals: GoalDate[];
}

/**
 * "Choose this rule" with the confirm dialog: nothing is saved before Confirm.
 * Once a plan is saved, the button opens the change screen instead (FR-45),
 * where the before → after is shown first.
 */
export function ChooseRule({
  rule,
  name,
  splitJson,
  spend,
  goals = [],
  disabled = false,
  onChosen,
  onChange,
}: {
  rule: Rule;
  name: string;
  splitJson: string;
  spend: Period | null;
  goals?: GoalDate[];
  disabled?: boolean;
  onChosen: (chosen: ChosenPlan) => void;
  onChange?: (choice: PlanChoice) => void;
}): React.JSX.Element {
  const s = useStrings();
  const plan = usePlan();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    const r = await plan.choose(rule, splitJson);
    setBusy(false);
    setAsking(false);
    if (r === null) {
      setMessage(s.common.somethingWrong);
    } else if ('alreadyChangedToday' in r) {
      setMessage(
        s.plan.alreadyChangedToday(r.alreadyChangedToday.nextAllowedOn),
      );
    } else if (spend !== null) {
      onChosen({ name, spend, goals });
    }
  };

  if (plan.current !== null && onChange) {
    return (
      <Button
        testID="choose"
        label={s.change.changeTo}
        disabled={disabled || spend === null}
        onPress={() => onChange({ rule, name, splitJson })}
      />
    );
  }

  return (
    <>
      {message ? (
        <AppText
          variant="bodyMedium"
          color="error"
          accessibilityLiveRegion="polite"
        >
          {message}
        </AppText>
      ) : null}
      <Button
        testID="choose"
        label={s.plan.chooseThis}
        disabled={disabled || spend === null}
        onPress={() => setAsking(true)}
      />
      <Dialog
        visible={asking}
        title={s.plan.confirmTitle}
        body={s.plan.confirmBody(name)}
        confirmLabel={s.plan.confirm}
        cancelLabel={s.plan.goBack}
        busy={busy}
        onConfirm={confirm}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
