import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  Sheet,
  TextField,
  formatRupees,
  paiseToInput,
  parseRupees,
  spacing,
} from '../../../ui';
import { splitYearMonth, yearMonth } from '../hooks/steps';
import type {
  FixedCost,
  FixedCostPreset,
  FormProblem,
} from '../hooks/useOnboarding';
import { MonthSheet } from './MonthSheet';
import { ProblemText } from './ProblemText';

const REPEATS = [1, 2, 3, 6, 12];

export interface FixedCostSheetProps {
  /** null when closed; a preset (or "own") when open. */
  preset: FixedCostPreset | 'own' | null;
  /** The saved cost being changed; it opens filled in. */
  cost?: FixedCost | null;
  onClose: () => void;
  onSave: (cost: FixedCost) => Promise<FormProblem[]>;
  /** The engine's monthly set-aside for a non-monthly cost (FR-12). */
  monthlyOf: (
    name: string,
    amountPaise: number,
    repeatMonths: number,
  ) => Promise<number | null>;
}

/** Bottom sheet to add a fixed cost: name, amount, due day, how often it repeats. */
export function FixedCostSheet({
  preset,
  cost = null,
  onClose,
  onSave,
  monthlyOf,
}: FixedCostSheetProps): React.JSX.Element {
  const s = useStrings();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [repeat, setRepeat] = useState(1);
  const [dueMonth, setDueMonth] = useState<number | null>(null);
  const [pickingMonth, setPickingMonth] = useState(false);
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [busy, setBusy] = useState(false);
  const [monthly, setMonthly] = useState<number | null>(null);
  const earliestMonth = useMemo(() => {
    const now = new Date();
    return yearMonth(now.getFullYear(), now.getMonth() + 1);
  }, []);

  // A non-monthly cost shows what it sets aside each month, from the engine.
  // A late answer for an older amount is dropped.
  useEffect(() => {
    const amountPaise = parseRupees(amount);
    setMonthly(null);
    if (repeat === 1 || amountPaise === null || amountPaise <= 0) {
      return;
    }
    let live = true;
    monthlyOf(name.trim() || '-', amountPaise, repeat).then(m => {
      if (live) {
        setMonthly(m);
      }
    });
    return () => {
      live = false;
    };
  }, [amount, repeat, name, monthlyOf]);

  useEffect(() => {
    if (preset !== null && cost !== null) {
      setName(cost.name);
      setAmount(paiseToInput(cost.amountPaise));
      setDueDay(String(cost.dueDay));
      setRepeat(cost.repeatMonths);
      setDueMonth(cost.nextDueYearMonth ?? null);
      setProblems([]);
    } else if (preset !== null) {
      setName(preset === 'own' ? '' : s.fixed.presets[preset]);
      setAmount('');
      setDueDay('');
      setRepeat(1);
      setDueMonth(null);
      setProblems([]);
    }
  }, [preset, cost, s]);

  const monthLabel = (ym: number) => {
    const { year, month } = splitYearMonth(ym);
    return `${s.goal.months[month - 1]} ${year}`;
  };

  const save = async () => {
    const amountPaise = parseRupees(amount);
    if (amountPaise === null) {
      setProblems(['AmountInvalid']);
      return;
    }
    const day = Number.parseInt(dueDay, 10);
    setBusy(true);
    const found = await onSave({
      id: cost?.id ?? 0,
      preset: preset === 'own' || preset === null ? null : preset,
      name: name.trim(),
      amountPaise,
      dueDay: Number.isNaN(day) ? 0 : day,
      repeatMonths: repeat,
      paidFromIncomeId: cost?.paidFromIncomeId ?? null,
      endsOnEpochDay: cost?.endsOnEpochDay ?? null,
      nextDueYearMonth: repeat === 1 ? null : dueMonth,
    });
    setBusy(false);
    setProblems(found);
    if (found.length === 0) {
      onClose();
    }
  };

  return (
    <>
      <Sheet
        visible={preset !== null && !pickingMonth}
        title={s.fixed.sheetTitle}
        subtitle={s.fixed.sheetSubtitle}
        onClose={onClose}
        footer={
          <Button
            testID="save-cost"
            label={cost ? s.common.save : s.fixed.add}
            busy={busy}
            onPress={save}
          />
        }
      >
        <TextField
          testID="cost-name"
          label={s.fixed.name}
          value={name}
          onChangeText={setName}
        />
        <View style={styles.row}>
          <View style={styles.grow}>
            <TextField
              testID="cost-amount"
              label={s.fixed.amount}
              prefix={s.common.rupee}
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
            />
          </View>
          <View style={styles.day}>
            <TextField
              testID="cost-due"
              label={s.fixed.dueDay}
              value={dueDay}
              onChangeText={t => setDueDay(t.replace(/\D/g, '').slice(0, 2))}
              keyboardType="number-pad"
              placeholder="1–31"
            />
          </View>
        </View>
        <View style={styles.group}>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.fixed.repeats}
          </AppText>
          <View style={styles.chips}>
            {REPEATS.map(r => (
              <Chip
                key={r}
                testID={`repeat-${r}`}
                label={s.fixed.repeatEvery[r]}
                selected={repeat === r}
                onPress={() => setRepeat(r)}
              />
            ))}
          </View>
          {monthly !== null ? (
            <AppText testID="cost-monthly" variant="bodyMedium" color="primary">
              {s.fixed.setAside(formatRupees(monthly))}
            </AppText>
          ) : (
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {s.fixed.notMonthlyHint}
            </AppText>
          )}
        </View>
        {repeat > 1 ? (
          <View style={styles.group}>
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {s.fixed.dueMonth}
            </AppText>
            <Button
              testID="cost-due-month"
              variant="secondary"
              label={
                dueMonth !== null ? monthLabel(dueMonth) : s.fixed.dueMonthHint
              }
              onPress={() => setPickingMonth(true)}
            />
          </View>
        ) : null}
        <ProblemText problems={problems} />
      </Sheet>
      <MonthSheet
        visible={pickingMonth}
        earliest={earliestMonth}
        value={dueMonth}
        title={s.fixed.pickDueMonth}
        clearLabel={s.fixed.noDueMonth}
        onPick={ym => {
          setDueMonth(ym);
          setPickingMonth(false);
        }}
        onClose={() => setPickingMonth(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  grow: { flex: 1 },
  day: { width: 110 },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
