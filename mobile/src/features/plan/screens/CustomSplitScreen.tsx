import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  BucketDot,
  Card,
  Chip,
  Screen,
  Slider,
  formatRupees,
  radius,
  spacing,
  useColors,
  type BucketKind,
} from '../../../ui';
import { ChooseRule, type ChosenPlan } from '../components/ChooseRule';
import { GoalCheckCard } from '../components/GoalCheckCard';
import type { PlanChoice } from '../hooks/useChangePlan';
import { useGoalCheck } from '../hooks/useGoalCheck';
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

/** Your own Spend · Invest · Save on 1% sliders, each part's money from the engine (FR-22). */
export function CustomSplitScreen({
  initialShares,
  onBack,
  onChosen,
  onChange,
  onEditGoal,
}: {
  initialShares?: Shares;
  onBack: () => void;
  onChosen: (chosen: ChosenPlan) => void;
  /** Once a plan is saved: opens the change screen (FR-45). */
  onChange?: (choice: PlanChoice) => void;
  /** Opens Goal editing if daily floor prevents meeting a target date (FR-18). */
  onEditGoal?: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const custom = useCustomSplit(initialShares);
  const ok = custom.total === FULL;
  const goalCheck = useGoalCheck(ok && custom.summary ? custom.rule : null);
  const belowFloor =
    custom.summary !== null &&
    plan.dailyFloor > 0 &&
    custom.summary.spend.day < plan.dailyFloor;
  const over = custom.total > FULL;
  const off = percentOf(Math.abs(custom.total - FULL));
  const offAmount = custom.off === null ? null : formatRupees(custom.off);
  const bucketColor: Record<BucketKind, string> = {
    spend: colors.bucketSpend,
    invest: colors.bucketInvest,
    save: colors.bucketSave,
  };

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
          onChange={onChange}
        />
      }
    >
      {PARTS.map((p, i) => {
        const amount = custom.parts[i];
        const label = s.plan.buckets[p.name] ?? p.name;
        const pct = percentOf(custom.shares[i]);
        const shown =
          amount === null ? `${pct}%` : `${pct}% · ${formatRupees(amount)}`;
        return (
          <Card key={p.name} style={styles.part}>
            <View style={styles.row}>
              <BucketDot kind={p.kind} />
              <AppText variant="titleMedium" style={styles.grow}>
                {label}
              </AppText>
              <AppText testID={`share-${p.kind}`} variant="labelLarge">
                {shown}
              </AppText>
            </View>
            <Slider
              testID={`slider-${p.kind}`}
              value={pct}
              max={100}
              color={bucketColor[p.kind]}
              accessibilityLabel={label}
              accessibilityText={shown}
              onChange={v => custom.setShare(i, v * STEP)}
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
        <View style={styles.row}>
          <AppText
            variant="titleMedium"
            color={ok ? 'onPrimaryContainer' : 'error'}
            style={styles.grow}
          >
            {s.plan.total(percentOf(custom.total))}
          </AppText>
          <AppText
            testID="total-off"
            variant="labelLarge"
            color={ok ? 'onPrimaryContainer' : 'error'}
          >
            {ok
              ? s.plan.perfect
              : `${over ? s.plan.over(off) : s.plan.under(off)}${
                  offAmount ? ` · ${offAmount}` : ''
                }`}
          </AppText>
        </View>
        {!ok && offAmount && custom.toPlan !== null ? (
          <AppText testID="total-note" variant="bodyMedium" color="error">
            {over
              ? s.plan.overNote(offAmount, formatRupees(custom.toPlan))
              : s.plan.underNote(offAmount)}
          </AppText>
        ) : null}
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
          {belowFloor ? (
            <Card>
              <AppText
                testID="custom-floor-warning"
                variant="bodyMedium"
                color="error"
              >
                {s.plan.floorWarning(
                  formatRupees(custom.summary.spend.day),
                  formatRupees(plan.dailyFloor),
                )}
              </AppText>
            </Card>
          ) : null}
          <GoalDates
            goals={plan.goals.map(g => ({
              name: g.name,
              targetPaise: g.targetPaise,
            }))}
            dates={custom.summary.goals}
            perMonth={custom.summary.goalsPerMonth}
          />
          <GoalCheckCard
            checks={goalCheck.checks}
            dailyFloor={goalCheck.dailyFloor}
            keptIds={goalCheck.keptIds}
            onKeep={goalCheck.keep}
            onEditGoal={onEditGoal}
          />
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  part: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  total: { borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
