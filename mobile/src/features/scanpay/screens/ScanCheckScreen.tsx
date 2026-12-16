import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintCallout,
  MintHeader,
  MintHero,
  MintRow,
  MintStatusBanner,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import {
  useScanPay,
  type Afford,
  type PayBucket,
  type ScanPayDeps,
} from '../hooks/useScanPay';

export interface ScanCheckScreenProps {
  spendLeft: number;
  fundedCapPaise?: number | null;
  payeeName?: string;
  upiId?: string;
  amountPaise?: number;
  buckets?: PayBucket[];
  check?: (price: number) => Promise<Afford | null>;
  deps?: ScanPayDeps;
  onOpenScanner: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #62 Tools & Plus · Scan & Pay pre-payment check (01 · Mint). */
export function ScanCheckScreen({
  spendLeft,
  fundedCapPaise = null,
  payeeName = 'Merchant UPI',
  upiId = 'merchant@upi',
  amountPaise = 42000,
  deps,
  onOpenScanner,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ScanCheckScreenProps): React.JSX.Element {
  const s = useStrings();
  const pay = useScanPay(deps);

  return (
    <Screen
      testID="mint-scan-check"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={s.scanPay.title}
      subtitle={s.scanPay.intro}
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
      <MintStatusBanner
        status={pay.step.kind === 'upgrade' ? 'plus' : 'implemented'}
      />

      <MintHero
        eyebrow={payeeName}
        amount={formatRupees(amountPaise)}
        subtitle={upiId}
      />

      <Card style={styles.card}>
        <MintRow
          label={s.ask.spendLeft(formatRupees(spendLeft))}
          detail={
            fundedCapPaise !== null
              ? s.ask.afford.fundedLimitNote(formatRupees(fundedCapPaise))
              : undefined
          }
          amount={formatRupees(spendLeft)}
        />
        <MintRow
          label={s.scanPay.recent}
          detail={s.scanPay.noRecent}
          icon="qr"
          divider={false}
        />
      </Card>

      <MintCallout>{s.scanPay.safety}</MintCallout>

      <View style={styles.actions}>
        <Button
          testID="scan-check-open"
          label={s.scanPay.scan}
          onPress={onOpenScanner}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
