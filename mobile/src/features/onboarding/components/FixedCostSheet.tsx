import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  Sheet,
  TextField,
  parseRupees,
  spacing,
} from '../../../ui';
import type {
  FixedCost,
  FixedCostPreset,
  FormProblem,
} from '../hooks/useOnboarding';
import { ProblemText } from './ProblemText';

const REPEATS = [1, 2, 3, 6, 12];

export interface FixedCostSheetProps {
  /** null when closed; a preset (or "own") when open. */
  preset: FixedCostPreset | 'own' | null;
  onClose: () => void;
  onSave: (cost: FixedCost) => Promise<FormProblem[]>;
}

/** Bottom sheet to add a fixed cost: name, amount, due day, how often it repeats. */
export function FixedCostSheet({
  preset,
  onClose,
  onSave,
}: FixedCostSheetProps): React.JSX.Element {
  const s = useStrings();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDay, setDueDay] = useState('');
  const [repeat, setRepeat] = useState(1);
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (preset !== null) {
      setName(preset === 'own' ? '' : s.fixed.presets[preset]);
      setAmount('');
      setDueDay('');
      setRepeat(1);
      setProblems([]);
    }
  }, [preset, s]);

  const save = async () => {
    const amountPaise = parseRupees(amount);
    if (amountPaise === null) {
      setProblems(['AmountInvalid']);
      return;
    }
    const day = Number.parseInt(dueDay, 10);
    setBusy(true);
    const found = await onSave({
      id: 0,
      preset: preset === 'own' || preset === null ? null : preset,
      name: name.trim(),
      amountPaise,
      dueDay: Number.isNaN(day) ? 0 : day,
      repeatMonths: repeat,
      paidFromIncomeId: null,
      endsOnEpochDay: null,
    });
    setBusy(false);
    setProblems(found);
    if (found.length === 0) {
      onClose();
    }
  };

  return (
    <Sheet
      visible={preset !== null}
      title={s.fixed.sheetTitle}
      subtitle={s.fixed.sheetSubtitle}
      onClose={onClose}
      footer={
        <Button
          testID="save-cost"
          label={s.fixed.add}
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
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.fixed.notMonthlyHint}
        </AppText>
      </View>
      <ProblemText problems={problems} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.md },
  grow: { flex: 1 },
  day: { width: 110 },
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
