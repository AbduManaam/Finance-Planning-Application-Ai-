import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  Sheet,
  TextField,
  paiseToInput,
  parseRupees,
  spacing,
} from '../../../ui';
import type {
  FormProblem,
  IncomeSource,
  IncomeType,
} from '../hooks/useOnboarding';
import { ProblemText } from './ProblemText';

const TYPES: IncomeType[] = [
  'salary',
  'freelance',
  'business',
  'pension',
  'rent',
  'allowance',
  'other',
];
const IRREGULAR_BY_DEFAULT: IncomeType[] = ['freelance', 'business'];

export interface IncomeSheetProps {
  visible: boolean;
  another: boolean;
  /** The saved income being changed; it opens filled in. */
  income?: IncomeSource | null;
  onClose: () => void;
  onSave: (income: IncomeSource) => Promise<FormProblem[]>;
}

/** Bottom sheet to add one income: type, amount, how often, pay day or lowest month. */
export function IncomeSheet({
  visible,
  another,
  income = null,
  onClose,
  onSave,
}: IncomeSheetProps): React.JSX.Element {
  const s = useStrings();
  const [type, setType] = useState<IncomeType>(
    another ? 'freelance' : 'salary',
  );
  const [amount, setAmount] = useState('');
  const [irregular, setIrregular] = useState(another);
  const [payDay, setPayDay] = useState('');
  const [minimum, setMinimum] = useState('');
  const [problems, setProblems] = useState<FormProblem[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (visible && income !== null) {
      setType(income.type);
      setIrregular(income.frequency === 'irregular');
      setAmount(paiseToInput(income.amountPaise));
      setPayDay(income.payDay === null ? '' : String(income.payDay));
      setMinimum(
        income.minimumPaise === null ? '' : paiseToInput(income.minimumPaise),
      );
      setProblems([]);
    } else if (visible) {
      setType(another ? 'freelance' : 'salary');
      setIrregular(another);
      setAmount('');
      setPayDay('');
      setMinimum('');
      setProblems([]);
    }
  }, [visible, another, income]);

  const pickType = (t: IncomeType) => {
    setType(t);
    setIrregular(IRREGULAR_BY_DEFAULT.includes(t));
  };

  const save = async () => {
    const amountPaise = parseRupees(amount);
    const minimumPaise =
      irregular && minimum.trim() !== '' ? parseRupees(minimum) : null;
    if (
      amountPaise === null ||
      (irregular && minimum.trim() !== '' && minimumPaise === null)
    ) {
      setProblems(['AmountInvalid']);
      return;
    }
    const day = Number.parseInt(payDay, 10);
    setBusy(true);
    const found = await onSave({
      id: income?.id ?? 0,
      type,
      // A changed type takes that type's name; an unchanged one keeps its own.
      name:
        income !== null && income.type === type
          ? income.name
          : s.income.types[type],
      amountPaise,
      frequency: irregular ? 'irregular' : 'monthly',
      payDay: irregular || Number.isNaN(day) ? null : day,
      minimumPaise,
      paysFixedCosts: income?.paysFixedCosts ?? false,
    });
    setBusy(false);
    setProblems(found);
    if (found.length === 0) {
      onClose();
    }
  };

  return (
    <Sheet
      visible={visible}
      title={
        income !== null
          ? income.name
          : another
          ? s.income.sheetTitleAnother
          : s.income.sheetTitle
      }
      onClose={onClose}
      footer={
        <Button
          testID="save-income"
          label={s.common.save}
          busy={busy}
          onPress={save}
        />
      }
    >
      <View style={styles.group}>
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.income.type}
        </AppText>
        <View style={styles.chips}>
          {TYPES.map(t => (
            <Chip
              key={t}
              testID={`type-${t}`}
              label={s.income.types[t]}
              selected={type === t}
              onPress={() => pickType(t)}
            />
          ))}
        </View>
      </View>
      <TextField
        testID="income-amount"
        label={irregular ? s.income.amountEstimate : s.income.amountMonthly}
        prefix={s.common.rupee}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        placeholder="45,000"
      />
      <View style={styles.group}>
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.income.frequency}
        </AppText>
        <View style={styles.chips}>
          <Chip
            testID="freq-monthly"
            label={s.income.monthly}
            selected={!irregular}
            onPress={() => setIrregular(false)}
          />
          <Chip
            testID="freq-irregular"
            label={s.income.irregular}
            selected={irregular}
            onPress={() => setIrregular(true)}
          />
        </View>
      </View>
      {irregular ? (
        <>
          <TextField
            testID="income-minimum"
            label={s.income.minimum}
            prefix={s.common.rupee}
            value={minimum}
            onChangeText={setMinimum}
            keyboardType="decimal-pad"
          />
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.income.minimumHint}
          </AppText>
        </>
      ) : (
        <TextField
          testID="income-payday"
          label={s.income.payDay}
          value={payDay}
          onChangeText={t => setPayDay(t.replace(/\D/g, '').slice(0, 2))}
          keyboardType="number-pad"
          placeholder="1"
        />
      )}
      <ProblemText problems={problems} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
