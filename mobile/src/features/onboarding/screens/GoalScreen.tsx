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
  paiseToInput,
  parseRupees,
  radius,
  sizes,
  spacing,
  useColors,
} from '../../../ui';
import { GoalRow } from '../components/GoalRow';
import { MonthSheet } from '../components/MonthSheet';
import { ProblemText } from '../components/ProblemText';
import { TOTAL_STEPS, firstGoalMonth, splitYearMonth } from '../hooks/steps';
import {
  useOnboarding,
  type FormProblem,
  type Goal,
  type GoalPreset,
} from '../hooks/useOnboarding';
import type { StepProps } from './AgeScreen';

type PickablePreset = Exclude<GoalPreset, 'emergency_fund'>;
const PRESETS: PickablePreset[] = ['trip', 'bike', 'phone'];

/** In v1, 1 personal goal is allowed alongside the emergency fund (FR-92); v2 raises this cap to 5. */
export const MAX_GOALS_V1 = 1;

/**
 * Step 5: goals (FR-14 to FR-16). v1 allows 1 personal goal plus the
 * emergency fund (up to 5 in v2). The emergency fund is offered first when
 * fixed costs exist (FR-15) and can be edited or removed cleanly. Optional (FR-79).
 */
export function GoalScreen({
  onNext,
  onBack,
  finishing = false,
  maxGoals = MAX_GOALS_V1,
}: StepProps & {
  /** Opened after onboarding: keeps no step bar and finishes back to caller. */
  finishing?: boolean;
  /** Cap on saved personal goals (emergency fund excluded); defaults to v1 limit (1). */
  maxGoals?: number;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const o = useOnboarding();
  const earliest = useMemo(() => firstGoalMonth(new Date()), []);
  const [preset, setPreset] = useState<PickablePreset | 'own' | null>(null);
  /** The saved goal being changed, or null when adding a new one. */
  const [changing, setChanging] = useState<Goal | null>(null);
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [saved, setSaved] = useState('');
  const [month, setMonth] = useState<number | null>(null);
  const [picking, setPicking] = useState(false);
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [fundDismissed, setFundDismissed] = useState(false);
  const goals = [...o.goals].sort((a, b) => a.priority - b.priority);
  const hasFund = goals.some(g => g.preset === 'emergency_fund');
  const editing = preset !== null;
  const personalGoalsCount = goals.filter(
    g => g.preset !== 'emergency_fund',
  ).length;
  const atLimit = personalGoalsCount >= maxGoals;

  const pick = (p: PickablePreset | 'own') => {
    setChanging(null);
    setPreset(p);
    setName(p === 'own' ? '' : s.goal.presets[p]);
    setTarget('');
    setSaved('');
    setMonth(null);
    setProblems([]);
  };

  /** Opens a saved goal filled in. The emergency fund keeps its preset. */
  const edit = (g: Goal) => {
    setChanging(g);
    setPreset(
      g.preset === null || g.preset === 'emergency_fund' ? 'own' : g.preset,
    );
    setName(g.name);
    setTarget(paiseToInput(g.targetPaise));
    setSaved(g.savedPaise > 0 ? paiseToInput(g.savedPaise) : '');
    setMonth(g.targetYearMonth);
    setProblems([]);
  };

  const close = () => {
    setChanging(null);
    setPreset(null);
    setProblems([]);
  };

  const monthLabel = (ym: number) => {
    const { year, month: m } = splitYearMonth(ym);
    return `${s.goal.monthsLong[m - 1]} ${year}`;
  };

  const save = async () => {
    if (busy || preset === null) {
      return; // a second tap while saving adds nothing
    }
    const targetPaise = parseRupees(target);
    const savedPaise = saved.trim() === '' ? 0 : parseRupees(saved);
    if (targetPaise === null || savedPaise === null) {
      setProblems(['AmountInvalid']);
      return;
    }
    setBusy(true);
    const found = await o.saveGoal({
      id: changing?.id ?? 0,
      preset:
        changing?.preset === 'emergency_fund'
          ? 'emergency_fund'
          : preset === 'own'
          ? null
          : preset,
      // A preset goal left without a name keeps the preset's name.
      name: name.trim() || (preset === 'own' ? '' : s.goal.presets[preset]),
      targetPaise,
      savedPaise,
      targetYearMonth: month,
      priority: changing?.priority ?? goals.length + 1,
    });
    setBusy(false);
    setProblems(found);
    if (found.length === 0) {
      close();
    }
  };

  const move = (index: number, by: -1 | 1) => {
    const ids = goals.map(g => g.id);
    [ids[index], ids[index + by]] = [ids[index + by], ids[index]];
    return o.setGoalOrder(ids);
  };

  const detail = (g: (typeof goals)[number]) =>
    [
      g.targetYearMonth ? monthLabel(g.targetYearMonth) : '',
      g.savedPaise > 0 ? s.goal.savedOf(formatRupees(g.savedPaise)) : '',
    ]
      .filter(Boolean)
      .join(' · ');

  return (
    <Screen
      testID="goal"
      title={s.goal.title}
      subtitle={s.goal.subtitle}
      step={finishing ? undefined : { current: 5, total: TOTAL_STEPS }}
      onBack={editing ? undefined : onBack}
      footer={
        <>
          <Button
            testID="next"
            label={finishing ? s.common.done : s.common.next}
            disabled={editing}
            onPress={onNext}
          />
          {editing || finishing || goals.length > 0 ? null : (
            <Button
              testID="skip-goal"
              variant="text"
              label={s.goal.skip}
              onPress={onNext}
            />
          )}
        </>
      }
    >
      {!hasFund && !fundDismissed && o.emergencyFund !== null ? (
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
            busy={busy}
            onPress={async () => {
              if (busy) {
                return;
              }
              setBusy(true);
              await o.addEmergencyFund(s.emergency.name);
              setBusy(false);
            }}
          />
          <Button
            testID="fund-not-now"
            variant="text"
            label={s.emergency.notNow}
            onPress={() => setFundDismissed(true)}
          />
        </View>
      ) : null}
      {goals.map((g, i) => (
        <GoalRow
          key={g.id}
          testID={`goal-row-${i}`}
          title={g.name}
          detail={detail(g)}
          amount={formatRupees(g.targetPaise)}
          onUp={i > 0 ? () => move(i, -1) : undefined}
          onDown={i < goals.length - 1 ? () => move(i, 1) : undefined}
          onEdit={() => edit(g)}
          onRemove={() => {
            if (g.preset === 'emergency_fund') {
              setFundDismissed(false);
            }
            return o.deleteGoal(g.id);
          }}
        />
      ))}
      {atLimit ? (
        editing ? null : (
          <View
            testID="goal-v1-limit"
            style={[styles.note, { backgroundColor: colors.surfaceVariant }]}
          >
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {s.goal.v1Limit}
            </AppText>
          </View>
        )
      ) : (
        <View style={styles.chips}>
          {PRESETS.map(p => (
            <Chip
              key={p}
              testID={`goal-${p}`}
              label={s.goal.presets[p]}
              selected={changing === null && preset === p}
              onPress={() => pick(p)}
            />
          ))}
          <Chip
            testID="goal-own"
            label={s.goal.yourOwn}
            selected={changing === null && preset === 'own'}
            onPress={() => pick('own')}
          />
        </View>
      )}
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
          {changing === null ? (
            <TextField
              testID="goal-saved"
              label={s.goal.saved}
              prefix={s.common.rupee}
              value={saved}
              onChangeText={setSaved}
              keyboardType="decimal-pad"
            />
          ) : (
            <View
              testID="goal-saved-readonly"
              style={[styles.note, { backgroundColor: colors.surfaceVariant }]}
            >
              <AppText variant="titleMedium">
                {s.goal.savedOf(formatRupees(changing.savedPaise))}
              </AppText>
              <AppText variant="bodyMedium" color="onSurfaceVariant">
                {s.goal.savedReadOnlyNote}
              </AppText>
            </View>
          )}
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
          <View style={styles.formButtons}>
            <Button
              testID="save-goal"
              label={s.goal.saveGoal}
              busy={busy}
              onPress={save}
            />
            <Button
              testID="cancel-goal"
              variant="text"
              label={s.common.cancel}
              onPress={close}
            />
          </View>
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
  formButtons: { gap: spacing.xs },
});
