import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  BucketDot,
  Card,
  Chip,
  Screen,
  formatRupees,
  radius,
  spacing,
  useColors,
  type BucketKind,
} from '../../../ui';
import { ChooseRule, type ChosenPlan } from '../components/ChooseRule';
import { GoalDates } from '../components/GoalDates';
import { PeriodSummary } from '../components/PeriodSummary';
import { ruleName } from '../components/text';
import {
  FULL,
  STEP,
  useCustomSplit,
  type Shares,
} from '../hooks/useCustomSplit';
import { percentOf, usePlan } from '../hooks/usePlan';

const PARTS: { kind: BucketKind; name: 'Spend' | 'Invest' | 'Save' }[] = [
  { kind: 'spend', name: 'Spend' },
  { kind: 'invest', name: 'Invest' },
  { kind: 'save', name: 'Save' },
];

const PRESETS: { shares: Shares; tight: boolean }[] = [
  { shares: [7000, 1500, 1500], tight: true },
  { shares: [6000, 2000, 2000], tight: false },
];

/** Your own Spend · Invest · Save, in 5% steps, previewed by the engine (FR-22). */
export function CustomSplitScreen({
  onBack,
  onChosen,
}: {
  onBack: () => void;
  onChosen: (chosen: ChosenPlan) => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const custom = useCustomSplit();
  const ok = custom.total === FULL;
  const off = percentOf(Math.abs(custom.total - FULL));

  return (
    <Screen
      testID="custom"
      title={s.plan.customTitle}
      subtitle={s.plan.customSubtitle}
      onBack={onBack}
      footer={
        <ChooseRule
          rule={custom.rule}
          name={ruleName(s, custom.rule)}
          splitJson={JSON.stringify(custom.rule)}
          spend={custom.summary?.spend ?? null}
          goals={custom.summary?.goals}
          disabled={!ok}
          onChosen={onChosen}
        />
      }
    >
      {PARTS.map((p, i) => {
        const amount = custom.summary?.buckets[i]?.amount;
        const label = s.plan.buckets[p.name] ?? p.name;
        return (
          <Card key={p.name} style={styles.part}>
            <BucketDot kind={p.kind} />
            <View style={styles.grow}>
              <AppText variant="titleMedium">{label}</AppText>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {amount === undefined
                  ? ' '
                  : `${formatRupees(amount)} ${s.plan.perMonth}`}
              </AppText>
            </View>
            <Step
              testID={`minus-${p.kind}`}
              label="−"
              a11y={s.plan.decrease(label)}
              onPress={() => custom.nudge(i, -STEP)}
            />
            <AppText
              testID={`share-${p.kind}`}
              variant="titleMedium"
              style={styles.pct}
            >
              {percentOf(custom.shares[i])}%
            </AppText>
            <Step
              testID={`plus-${p.kind}`}
              label="+"
              a11y={s.plan.increase(label)}
              onPress={() => custom.nudge(i, STEP)}
            />
          </Card>
        );
      })}
      <View
        testID="total"
        style={[
          styles.total,
          {
            backgroundColor: ok
              ? colors.primaryContainer
              : colors.surfaceVariant,
          },
        ]}
      >
        <AppText
          variant="titleMedium"
          color={ok ? 'onPrimaryContainer' : 'error'}
        >
          {s.plan.total(percentOf(custom.total))}
        </AppText>
        <AppText
          variant="labelLarge"
          color={ok ? 'onPrimaryContainer' : 'error'}
        >
          {ok
            ? s.plan.perfect
            : custom.total > FULL
            ? s.plan.over(off)
            : s.plan.under(off)}
        </AppText>
      </View>
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {s.plan.quickPresets}
      </AppText>
      <View style={styles.chips}>
        {PRESETS.map(p => {
          const label = p.shares.map(percentOf).join('·');
          return (
            <Chip
              key={label}
              testID={`preset-${label}`}
              label={p.tight ? `${label} ${s.plan.tightBudget}` : label}
              selected={p.shares.every((v, i) => v === custom.shares[i])}
              onPress={() => custom.set(p.shares)}
            />
          );
        })}
      </View>
      {custom.summary ? (
        <>
          <PeriodSummary summary={custom.summary} />
          <GoalDates
            goals={plan.goals.map(g => ({
              name: g.name,
              targetPaise: g.targetPaise,
            }))}
            dates={custom.summary.goals}
            perMonth={custom.summary.goalsPerMonth}
          />
        </>
      ) : null}
    </Screen>
  );
}

function Step({
  testID,
  label,
  a11y,
  onPress,
}: {
  testID: string;
  label: string;
  a11y: string;
  onPress: () => void;
}): React.JSX.Element {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      hitSlop={8}
      style={[styles.step, { borderColor: colors.surfaceVariant }]}
    >
      <AppText variant="titleMedium">{label}</AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  part: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  pct: { minWidth: 48, textAlign: 'center' },
  step: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  total: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderRadius: radius.md,
    padding: spacing.md,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
