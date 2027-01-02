import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  MintBottomNav,
  MintHeader,
  Screen,
  TextField,
  parseRupees,
  spacing,
} from '../../../ui';
import { useHome, type NewSpend, type PaymentMethod } from '../hooks/useHome';
import type { Afford } from '../hooks/usePlan';

const CATEGORIES = [
  'food',
  'travel',
  'shopping',
  'bills',
  'health',
  'other',
] as const;

export interface AddExpenseScreenProps {
  initialAmountPaise?: number | null;
  initialNote?: string | null;
  initialCategory?: string | null;
  initialMethod?: PaymentMethod | null;
  onReview: (spend: NewSpend, preview: Afford | null) => void;
  onVoice: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #15 Daily money · Add expense (01 · Mint). */
export function AddExpenseScreen({
  initialAmountPaise,
  initialNote,
  initialCategory,
  initialMethod,
  onReview,
  onVoice,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: AddExpenseScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.addExpense;
  const home = useHome();
  const [amountText, setAmountText] = useState(
    initialAmountPaise !== undefined &&
      initialAmountPaise !== null &&
      initialAmountPaise > 0
      ? String(Math.round(initialAmountPaise / 100))
      : '',
  );
  const [bucketIndex, setBucketIndex] = useState(0);
  const [category, setCategory] = useState<string>(initialCategory ?? 'food');
  const [note, setNote] = useState(initialNote ?? '');
  const [method, setMethod] = useState<PaymentMethod | null>(
    initialMethod ?? null,
  );
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState(false);

  const selectedBucket = home.buckets[bucketIndex] ?? home.buckets[0];

  const handleReview = async () => {
    const paise = parseRupees(amountText);
    if (paise === null || paise <= 0 || !selectedBucket) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setBusy(true);
    try {
      const preview =
        selectedBucket.kind === 'spend' ? await home.check(paise) : null;
      onReview(
        {
          amount: paise,
          bucket: selectedBucket,
          category,
          note: note.trim() || null,
          paymentMethod: method,
        },
        preview,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="mint-add-expense"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={t.subtitle}
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="home"
            onHome={onNavHome}
            onPlan={onNavPlan}
            onAsk={onNavAsk}
            onGoals={onNavGoals}
            labels={{
              home: s.home.dashboard,
              plan: s.home.planTab,
              ask: s.ask.open,
              goals: s.home.goalsTab,
            }}
          />
        ) : undefined
      }
    >
      <TextField
        testID="add-exp-amount"
        label={s.home.amount}
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="numeric"
      />

      <View style={styles.group}>
        <AppText variant="labelLarge">{s.home.fromBucket}</AppText>
        <View style={styles.chips}>
          {home.buckets.map((b, i) => (
            <Chip
              key={b.name}
              testID={`add-exp-bucket-${b.name}`}
              label={b.name}
              selected={i === bucketIndex}
              onPress={() => setBucketIndex(i)}
            />
          ))}
        </View>
      </View>

      <View style={styles.group}>
        <AppText variant="labelLarge">{s.home.category}</AppText>
        <View style={styles.chips}>
          {CATEGORIES.map(c => (
            <Chip
              key={c}
              testID={`add-exp-cat-${c}`}
              label={s.home.categories[c]}
              selected={c === category}
              onPress={() => setCategory(c)}
            />
          ))}
        </View>
      </View>

      <TextField
        testID="add-exp-note"
        label={s.home.whatFor}
        value={note}
        onChangeText={setNote}
        maxLength={140}
      />

      <View style={styles.group}>
        <AppText variant="labelLarge">{s.home.paymentMethod}</AppText>
        <View style={styles.chips}>
          {(['cash', 'upi', 'credit_card'] as const).map(m => (
            <Chip
              key={m}
              testID={`add-exp-method-${m}`}
              label={s.home.paymentMethods[m]}
              selected={method === m}
              onPress={() => setMethod(cur => (cur === m ? null : m))}
            />
          ))}
        </View>
      </View>

      {invalid ? (
        <AppText variant="bodyMedium" color="error">
          {t.invalidAmount}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        <Button
          testID="add-exp-review"
          label={t.review}
          busy={busy}
          onPress={handleReview}
        />
        <Button
          testID="add-exp-voice"
          variant="secondary"
          label={t.useVoice}
          onPress={onVoice}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  actions: { gap: spacing.sm },
});
