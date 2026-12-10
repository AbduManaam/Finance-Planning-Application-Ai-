import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  BucketDot,
  Button,
  Card,
  Chip,
  Screen,
  Sheet,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { ChooseRule, type ChosenPlan } from '../components/ChooseRule';
import type { PlanChoice } from '../hooks/useChangePlan';
import { useZeroBased } from '../hooks/useZeroBased';
import type { Kind } from '../hooks/usePlan';

const KINDS: Kind[] = ['spend', 'save', 'invest'];

/** Give every rupee a job until ₹0 is left (FR-23). */
export function ZeroBasedScreen({
  onBack,
  onChosen,
  onChange,
}: {
  onBack: () => void;
  onChosen: (chosen: ChosenPlan) => void;
  /** Once a plan is saved: opens the change screen (FR-45). */
  onChange?: (choice: PlanChoice) => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const zb = useZeroBased();
  const [adding, setAdding] = useState(false);

  return (
    <Screen
      testID="zero"
      title={s.plan.zeroTitle}
      onBack={onBack}
      footer={
        <ChooseRule
          rule={{ id: 'zero' }}
          name={s.plan.rules.zero.name}
          splitJson={zb.splitJson}
          spend={zb.spend}
          disabled={!zb.complete}
          onChosen={onChosen}
          onChange={onChange}
        />
      }
    >
      <View
        style={[
          styles.left,
          {
            backgroundColor: zb.complete
              ? colors.primaryContainer
              : colors.surface,
            borderColor: colors.primary,
          },
        ]}
      >
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {zb.complete ? s.plan.everyRupeeHasJob : s.plan.leftToPlan}
        </AppText>
        <View style={styles.leftRow}>
          <AppText testID="left" variant="displaySmall">
            {zb.left === null ? '' : formatRupees(zb.left)}
          </AppText>
          {zb.amount !== null ? (
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {s.plan.ofAmount(formatRupees(zb.amount))}
            </AppText>
          ) : null}
        </View>
      </View>
      {zb.jobs.map((j, i) => (
        <Card key={`${j.name}-${i}`} style={styles.job}>
          <BucketDot kind={j.kind} />
          <AppText variant="titleMedium" style={styles.grow}>
            {j.name}
          </AppText>
          <AppText variant="titleMedium">{formatRupees(j.amount)}</AppText>
          <Button
            variant="text"
            label="×"
            onPress={() => zb.remove(i)}
            style={styles.remove}
          />
        </Card>
      ))}
      {zb.complete ? null : (
        <>
          <Button
            testID="add-job"
            variant="secondary"
            label={`+ ${s.plan.addJob}`}
            onPress={() => setAdding(true)}
          />
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.plan.jobIdeas}
          </AppText>
        </>
      )}
      <JobSheet
        visible={adding}
        onClose={() => setAdding(false)}
        onAdd={zb.add}
      />
    </Screen>
  );
}

function JobSheet({
  visible,
  onClose,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  onAdd: (job: {
    name: string;
    kind: Kind;
    amount: number;
  }) => Promise<boolean>;
}): React.JSX.Element {
  const s = useStrings();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [kind, setKind] = useState<Kind>('spend');
  const [error, setError] = useState<string | null>(null);

  const add = async () => {
    const paise = parseRupees(amount);
    if (name.trim() === '') {
      setError(s.problems.NameMissing);
      return;
    }
    if (paise === null || paise <= 0) {
      setError(s.problems.AmountInvalid);
      return;
    }
    if (!(await onAdd({ name: name.trim(), kind, amount: paise }))) {
      setError(s.plan.tooMuch);
      return;
    }
    setName('');
    setAmount('');
    setKind('spend');
    setError(null);
    onClose();
  };

  return (
    <Sheet
      visible={visible}
      title={s.plan.addJob}
      onClose={onClose}
      footer={<Button testID="save-job" label={s.plan.addJob} onPress={add} />}
    >
      <TextField
        testID="job-name"
        label={s.plan.jobName}
        value={name}
        onChangeText={setName}
      />
      <TextField
        testID="job-amount"
        label={s.plan.jobAmount}
        prefix={s.common.rupee}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
      />
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {s.plan.jobKind}
      </AppText>
      <View style={styles.chips}>
        {KINDS.map(k => (
          <Chip
            key={k}
            testID={`kind-${k}`}
            label={s.plan.kinds[k]}
            selected={kind === k}
            onPress={() => setKind(k)}
          />
        ))}
      </View>
      {error ? (
        <AppText
          variant="bodyMedium"
          color="error"
          accessibilityLiveRegion="polite"
        >
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  left: {
    borderRadius: radius.lg,
    borderWidth: 1.5,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  leftRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  job: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  remove: { minHeight: 32, paddingHorizontal: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
