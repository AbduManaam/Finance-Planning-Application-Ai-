import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintBottomNav,
  MintCompare,
  MintHeader,
  MintHero,
  MintPill,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useHome, type NewSpend } from '../hooks/useHome';
import type { Afford } from '../hooks/usePlan';

export interface ExpenseConfirmScreenProps {
  spend: NewSpend;
  preview: Afford | null;
  onEdit: () => void;
  onSaved: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #17 Daily money · Expense confirm & impact preview (01 · Mint). */
export function ExpenseConfirmScreen({
  spend,
  preview,
  onEdit,
  onSaved,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ExpenseConfirmScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.expenseConfirm;
  const home = useHome();
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const methodText = spend.paymentMethod
    ? s.home.paymentMethods[spend.paymentMethod]
    : s.home.paymentMethods.upi;
  const categoryKey = spend.category as keyof typeof s.home.categories | null;
  const categoryLabel =
    categoryKey && categoryKey in s.home.categories
      ? s.home.categories[categoryKey]
      : spend.category ?? s.home.categories.other;
  const itemText = spend.note?.trim() || categoryLabel;

  const verdict = preview?.verdict ?? 'ok';
  const verdictTone =
    verdict === 'not_now' ? 'danger' : verdict === 'tight' ? 'warn' : 'default';

  const save = async () => {
    setSaving(true);
    setFailed(false);
    try {
      const ok = await home.add(spend);
      if (ok) {
        onSaved();
      } else {
        setFailed(true);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen
      testID="mint-expense-confirm"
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
      <MintHero
        eyebrow={spend.bucket.name}
        amount={formatRupees(spend.amount)}
        subtitle={itemText}
      />

      <Card style={styles.card}>
        <MintRow label={t.amount} amount={formatRupees(spend.amount)} />
        <MintRow label={t.item} amount={itemText} />
        <MintRow label={t.bucket} amount={spend.bucket.name} />
        <MintRow label={t.method} amount={methodText} divider={false} />
      </Card>

      {preview ? (
        <MintCompare
          subtitle={t.dailyLabel}
          before={formatRupees(preview.dailyBefore)}
          after={formatRupees(preview.dailyAfter)}
          beforeTestID="confirm-daily-before"
          afterTestID="confirm-daily-after"
        />
      ) : null}

      <View style={styles.pillRow}>
        <MintPill
          testID="confirm-verdict"
          label={s.home.verdict[verdict]}
          tone={verdictTone}
        />
      </View>

      {failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}

      <View style={styles.actions}>
        <Button
          testID="confirm-save-expense"
          label={t.save}
          busy={saving}
          onPress={save}
        />
        <Button
          testID="confirm-edit-expense"
          variant="secondary"
          label={t.edit}
          disabled={saving}
          onPress={onEdit}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  pillRow: { alignItems: 'flex-start' },
  actions: { gap: spacing.sm },
});
