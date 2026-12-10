import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  Screen,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  sizes,
  spacing,
  useColors,
} from '../../../ui';
import { ItemCard } from '../components/ItemCard';
import { MonthSheet } from '../components/MonthSheet';
import { ProblemText } from '../components/ProblemText';
import { TOTAL_STEPS, firstGoalMonth, splitYearMonth } from '../hooks/steps';
import {
  useOnboarding,
  type FormProblem,
  type GoalPreset,
} from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

type PickablePreset = Exclude<GoalPreset, 'emergency_fund'>;
const PRESETS: PickablePreset[] = ['trip', 'bike', 'phone'];

/** Step 5: one goal with an optional target month. More can be added later. */
export function GoalScreen({ onNext, onBack }: StepProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const o = useOnboarding();
  const earliest = useMemo(() => firstGoalMonth(new Date()), []);
  const [preset, setPreset] = useState<PickablePreset | 'own' | null>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [month, setMonth] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const userGoals = o.goals.filter(g => g.preset !== 'emergency_fund');
  const fund = o.goals.find(g => g.preset === 'emergency_fund');
  const editing = preset !== null;

  const pick = (p: PickablePreset | 'own') => {
    setPreset(p);
    setName(p === 'own' ? '' : s.goal.presets[p]);
    setProblems([]);
  };

  const monthLabel = (ym: number) => {
    const { year, month: m } = splitYearMonth(ym);
    return `${s.goal.monthsLong[m - 1]} ${year}`;
  };

  const finish = onNext;

  const next = async () => {
    if (!editing) {
      await finish();
      return;
    }
    const targetPaise = parseRupees(target);
    if (targetPaise === null) {
      setProblems(['AmountInvalid']);
      return;
    }
    setBusy(true);
    const found = await o.saveGoal({
      id: 0,
      preset: preset === 'own' ? null : preset,
      name: name.trim(),
      targetPaise,
      savedPaise: 0,
      targetYearMonth: month,
      priority: o.goals.length + 1,
    });
    setBusy(false);
    setProblems(found);
    if (found.length === 0) {
      await finish();
    }
  };

  return (
    <Screen
      testID="goal"
      title={s.goal.title}
      subtitle={s.goal.subtitle}
      step={{ current: 5, total: TOTAL_STEPS }}
      onBack={onBack}
      footer={
        <>
          <Button
            testID="next"
            label={s.common.next}
            busy={busy}
            onPress={next}
          />
          {editing ? null : (
            <Button
              testID="skip-goal"
              variant="text"
              label={s.goal.skip}
              onPress={finish}
            />
          )}
        </>
      }
    >
      {fund ? (
        <ItemCard
          title={fund.name}
          detail=""
          amount={formatRupees(fund.targetPaise)}
        />
      ) : o.emergencyFund !== null ? (
        <View
          style={[
            styles.note,
            styles.fund,
            { backgroundColor: colors.primaryContainer },
          ]}
        >
          <AppText variant="titleMedium" color="onPrimaryContainer">
            {s.emergency.title}
          </AppText>
          <AppText variant="bodyMedium" color="onPrimaryContainer">
            {s.emergency.body(formatRupees(o.emergencyFund))}
          </AppText>
          <Button
            testID="add-fund"
            variant="secondary"
            label={s.emergency.add}
            onPress={() => o.addEmergencyFund(s.emergency.name)}
          />
        </View>
      ) : null}
      {userGoals.map(g => (
        <ItemCard
          key={g.id}
          title={g.name}
          detail={g.targetYearMonth ? monthLabel(g.targetYearMonth) : ''}
          amount={formatRupees(g.targetPaise)}
        />
      ))}
      <View style={styles.chips}>
        {PRESETS.map(p => (
          <Chip
            key={p}
            testID={`goal-${p}`}
            label={s.goal.presets[p]}
            selected={preset === p}
            onPress={() => pick(p)}
          />
        ))}
        <Chip
          testID="goal-own"
          label={s.goal.yourOwn}
          selected={preset === 'own'}
          onPress={() => pick('own')}
        />
      </View>
      {editing ? (
        <>
          <TextField
            testID="goal-name"
            label={s.goal.name}
            value={name}
            onChangeText={setName}
          />
          <TextField
            testID="goal-target"
            label={s.goal.target}
            prefix={s.common.rupee}
            value={target}
            onChangeText={setTarget}
            keyboardType="decimal-pad"
          />
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.goal.targetDate}
          </AppText>
          <Pressable
            testID="goal-date"
            accessibilityRole="button"
            onPress={() => setPicking(true)}
            style={[
              styles.date,
              {
                backgroundColor: colors.surface,
                borderColor: colors.surfaceVariant,
              },
            ]}
          >
            <AppText
              variant="bodyLarge"
              color={month ? 'onSurface' : 'outline'}
            >
              {month ? monthLabel(month) : s.goal.pickDate}
            </AppText>
            <AppText variant="bodyLarge" color="onSurfaceVariant">
              📅
            </AppText>
          </Pressable>
          {month ? (
            <View
              style={[
                styles.note,
                { backgroundColor: colors.primaryContainer },
              ]}
            >
              <AppText variant="bodyMedium" color="onPrimaryContainer">
                ⓘ {s.goal.dateCheckNote}
              </AppText>
            </View>
          ) : null}
          <ProblemText problems={problems} />
        </>
      ) : null}
      <MonthSheet
        visible={picking}
        earliest={earliest}
        value={month}
        onClose={() => setPicking(false)}
        onPick={ym => {
          setMonth(ym);
          setPicking(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  date: {
    minHeight: sizes.minTouchTarget + 4,
    borderRadius: radius.md,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  note: { borderRadius: radius.md, padding: spacing.md },
  fund: { gap: spacing.sm },
});
