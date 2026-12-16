import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  Dialog,
  MintBottomNav,
  MintHeader,
  MintHero,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useHome, type Spend } from '../hooks/useHome';

export interface TransactionDetailScreenProps {
  spend: Spend;
  onAttachReceipt?: (spend: Spend) => void;
  onRemoved?: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #14 Daily money · Transaction detail (01 · Mint). */
export function TransactionDetailScreen({
  spend,
  onAttachReceipt,
  onRemoved,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: TransactionDetailScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.transaction;
  const home = useHome();
  const [confirmRemove, setConfirmRemove] = useState(false);

  const sourceText =
    spend.source === 'sms'
      ? t.sms
      : spend.source === 'scan'
      ? t.scan
      : t.manual;
  const titleText = spend.note ?? spend.category ?? spend.bucketName;

  return (
    <Screen
      testID="mint-transaction"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={titleText}
      subtitle={spend.spentOn}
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
        eyebrow={spend.bucketName}
        amount={formatRupees(spend.amountPaise)}
        subtitle={sourceText}
      />

      <Card style={styles.card}>
        <MintRow
          label={t.category}
          amount={spend.category ?? s.home.categories.other}
        />
        <MintRow label={t.bucket} amount={spend.bucketName} />
        <MintRow label={t.date} amount={spend.spentOn} />
        <MintRow label={t.status} amount={t.recorded} />
        {spend.paymentMethod ? (
          <MintRow
            label={t.method}
            amount={s.home.paymentMethods[spend.paymentMethod]}
          />
        ) : null}
        <MintRow label={t.source} amount={spend.source} divider={false} />
      </Card>

      <View style={styles.actions}>
        {onAttachReceipt ? (
          <Button
            testID="tx-attach-receipt"
            variant="secondary"
            label={t.attachBill}
            onPress={() => onAttachReceipt(spend)}
          />
        ) : null}
        {spend.id > 0 ? (
          <Button
            testID="tx-remove"
            variant="text"
            label={t.remove}
            onPress={() => setConfirmRemove(true)}
          />
        ) : null}
      </View>

      <Dialog
        visible={confirmRemove}
        title={t.remove}
        body={t.confirmRemove}
        confirmLabel={t.remove}
        cancelLabel={s.common.cancel}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={async () => {
          await home.remove(spend.id);
          setConfirmRemove(false);
          onRemoved?.();
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.xs },
  actions: { gap: spacing.sm },
});
