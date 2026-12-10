import React, { useState } from 'react';
import { useStrings } from '../../../i18n';
import { AppText, Button, Dialog } from '../../../ui';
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

/** "Choose this rule" with the confirm dialog: nothing is saved before Confirm. */
export function ChooseRule({
  rule,
  name,
  splitJson,
  spend,
  goals = [],
  disabled = false,
  onChosen,
}: {
  rule: Rule;
  name: string;
  splitJson: string;
  spend: Period | null;
  goals?: GoalDate[];
  disabled?: boolean;
  onChosen: (chosen: ChosenPlan) => void;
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
