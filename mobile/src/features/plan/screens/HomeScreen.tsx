import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Screen,
  Sheet,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { BucketList } from '../components/BucketList';
import { GoalDates } from '../components/GoalDates';
import { PlanProblem } from '../components/PlanProblem';
import { ruleName } from '../components/text';
import type { SetupItem } from '../hooks/useFinishSetup';
import { useHome } from '../hooks/useHome';
import { usePlan, type Afford } from '../hooks/usePlan';

/** Home after a plan is chosen (FR-41 safe to spend, FR-54 afford check). */
export function HomeScreen({
  onSettings,
  setup = [],
  onFinish,
}: {
  /** Shows a Settings button at the top when given. */
  onSettings?: () => void;
  /** Skipped onboarding steps to finish (FR-79). */
  setup?: SetupItem[];
  onFinish?: (item: SetupItem) => void;
} = {}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const home = useHome();
  const [adding, setAdding] = useState(false);
  const [last, setLast] = useState<Afford | null>(null);

  if (plan.error) {
    return (
      <Screen testID="home">
        <PlanProblem error={plan.error} />
      </Screen>
    );
  }
  if (home.loading) {
    return <Screen testID="home" />;
  }
  if (home.failed || home.rule === null) {
    return (
      <Screen testID="home">
        <AppText variant="bodyLarge" color="error">
          {s.home.failed}
        </AppText>
      </Screen>
    );
  }
  const month = s.goal.monthsLong[plan.today.getMonth()];

  return (
    <Screen
      testID="home"
      title={s.home.hello}
      subtitle={`${month} · ${ruleName(s, home.rule)}`}
    >
      {onSettings ? (
        <Button
          testID="open-settings"
          variant="text"
          label={`⚙ ${s.home.settings}`}
          onPress={onSettings}
          style={styles.settings}
        />
      ) : null}
      {onFinish && setup.length > 0 ? (
        <Card testID="finish-setup" style={styles.setup}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {s.home.finishSetup}
          </AppText>
          {setup.map(item => (
            <Button
              key={item}
              testID={`finish-${item}`}
              variant="secondary"
              label={s.home.setupItems[item]}
              onPress={() => onFinish(item)}
            />
          ))}
        </Card>
      ) : null}
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <AppText variant="labelMedium" color="onPrimary">
          {s.home.safeToday}
        </AppText>
        <AppText testID="home-daily" variant="displaySmall" color="onPrimary">
          {formatRupees(home.daily)}
        </AppText>
        <AppText testID="home-left" variant="bodyMedium" color="onPrimary">
          {s.home.spendLeft(
            formatRupees(home.spendLeft),
            formatRupees(home.spendMonth),
          )}
        </AppText>
        <AppText variant="labelMedium" color="onPrimary">
          {s.home.daysLeft(home.daysLeft)}
        </AppText>
      </View>
      {last ? (
        <Card style={styles.card}>
          <AppText
            testID="home-verdict"
            variant="titleMedium"
            color={last.verdict === 'ok' ? 'primary' : 'warning'}
          >
            {s.home.verdict[last.verdict]}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.dailyChange(
              formatRupees(last.dailyBefore),
              formatRupees(last.dailyAfter),
            )}
          </AppText>
        </Card>
      ) : null}
      <Button
        testID="add-spend"
        label={`+ ${s.home.addSpend}`}
        onPress={() => setAdding(true)}
      />
      <AppText variant="titleMedium">{s.home.recent}</AppText>
      {home.spends.length === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.home.noSpends}
        </AppText>
      ) : (
        <Card style={styles.card}>
          {home.spends.map(sp => (
            <View key={sp.id} style={styles.row}>
              <AppText variant="bodyLarge">{sp.label}</AppText>
              <AppText variant="bodyLarge">− {formatRupees(sp.amount)}</AppText>
            </View>
          ))}
        </Card>
      )}
      <AppText variant="titleMedium">{s.home.yourPlan}</AppText>
      <BucketList
        buckets={home.buckets}
        rule={home.rule.id === 'zero' ? undefined : home.rule}
      />
      {home.goalDates.length > 0 ? (
        <GoalDates
          goals={plan.goals.map(g => ({
            name: g.name,
            targetPaise: g.targetPaise,
          }))}
          dates={home.goalDates}
          perMonth={home.goalsPerMonth}
        />
      ) : null}
      <SpendSheet
        visible={adding}
        onClose={() => setAdding(false)}
        check={home.check}
        onAdd={async (label, amount) => {
          const r = await home.add(label || s.home.defaultLabel, amount);
          if (r) {
            setLast(r);
            setAdding(false);
          }
        }}
      />
    </Screen>
  );
}

function SpendSheet({
  visible,
  onClose,
  check,
  onAdd,
}: {
  visible: boolean;
  onClose: () => void;
  check: (price: number) => Promise<Afford | null>;
  onAdd: (label: string, amount: number) => Promise<void>;
}): React.JSX.Element {
  const s = useStrings();
  const [amount, setAmount] = useState('');
  const [label, setLabel] = useState('');
  const [preview, setPreview] = useState<Afford | null>(null);
  const [error, setError] = useState<string | null>(null);
  const paise = parseRupees(amount);

  useEffect(() => {
    let live = true;
    if (paise === null || paise <= 0) {
      setPreview(null);
      return;
    }
    check(paise).then(r => live && setPreview(r));
    return () => {
      live = false;
    };
  }, [paise, check]);

  const add = async () => {
    if (paise === null || paise <= 0) {
      setError(s.problems.AmountInvalid);
      return;
    }
    await onAdd(label.trim(), paise);
    setAmount('');
    setLabel('');
    setError(null);
  };

  return (
    <Sheet
      visible={visible}
      title={s.home.addSpend}
      subtitle={s.home.addSpendHint}
      onClose={onClose}
      footer={<Button testID="save-spend" label={s.home.add} onPress={add} />}
    >
      <TextField
        testID="spend-amount-input"
        label={s.home.amount}
        prefix={s.common.rupee}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={error}
      />
      <TextField
        testID="spend-label"
        label={s.home.whatFor}
        value={label}
        onChangeText={setLabel}
      />
      {preview ? (
        <View style={styles.preview}>
          <AppText
            testID="spend-verdict"
            variant="titleMedium"
            color={preview.verdict === 'ok' ? 'primary' : 'warning'}
          >
            {s.home.verdict[preview.verdict]}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.dailyChange(
              formatRupees(preview.dailyBefore),
              formatRupees(preview.dailyAfter),
            )}
          </AppText>
        </View>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  setup: { gap: spacing.sm },
  hero: {
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.xs,
  },
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  preview: { gap: spacing.xs },
  settings: { alignSelf: 'flex-end', minHeight: 32 },
});
