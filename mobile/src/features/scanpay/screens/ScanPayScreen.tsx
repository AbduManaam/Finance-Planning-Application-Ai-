import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  Screen,
  TextField,
  formatRupees,
  paiseToInput,
  parseRupees,
  spacing,
} from '../../../ui';
import {
  useBudgetCheck,
  useScanPay,
  type Afford,
  type PayBucket,
  type ScanPayDeps,
  type ScanPayment,
} from '../hooks/useScanPay';

type Strings = ReturnType<typeof useStrings>;

/**
 * Scan & Pay (FR-68 to FR-70): scan a UPI QR, pick the amount and bucket,
 * see the budget check, then pay in the user's own UPI app. PayPlan never
 * pays and never sees the PIN (FR-69, FR-101).
 */
export function ScanPayScreen({
  buckets,
  spendLeft,
  fundedCapPaise = null,
  check,
  onBack,
  deps,
}: {
  /** The plan's buckets, as Home shows them. */
  buckets: PayBucket[];
  /** Spend left this month, as Home shows it (from the engine). */
  spendLeft: number;
  /** Non-null when user-reported cash after obligations binds tighter than budget. */
  fundedCapPaise?: number | null;
  /** Home's afford check: what a payment from Spend does, from the engine. */
  check: (price: number) => Promise<Afford | null>;
  onBack: () => void;
  /** Fakes for tests; the app's own modules otherwise. */
  deps?: ScanPayDeps;
}): React.JSX.Element {
  const s = useStrings();
  const pay = useScanPay(deps);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };
  const problem = pay.problem ? (
    <AppText
      testID="scan-problem"
      variant="bodyMedium"
      color="error"
      accessibilityLiveRegion="polite"
    >
      {s.scanPay.problems[pay.problem]}
    </AppText>
  ) : null;
  const step = pay.step;

  if (step.kind === 'loading') {
    return <Screen testID="scan-pay" onBack={onBack} />;
  }
  if (step.kind === 'upgrade') {
    return (
      <Screen
        testID="scan-pay"
        title={s.scanPay.upgradeTitle}
        onBack={onBack}
        footer={<Button label={s.common.back} onPress={onBack} />}
      >
        <AppText testID="scan-upgrade" variant="bodyLarge">
          {s.scanPay.upgradeBody}
        </AppText>
      </Screen>
    );
  }
  if (step.kind === 'details') {
    return (
      <Details
        key={step.qr.raw}
        qr={step.qr}
        payeeAddress={step.payeeAddress}
        onCopyUpiId={pay.copyUpiId}
        buckets={buckets}
        spendLeft={spendLeft}
        fundedCapPaise={fundedCapPaise}
        check={check}
        busy={busy}
        problem={problem}
        onBack={pay.restart}
        onPay={(amount, bucket) =>
          run(() => pay.pay(step.qr, amount, bucket, s.scanPay.chooser))
        }
      />
    );
  }
  if (step.kind === 'paying') {
    return (
      <Screen testID="scan-pay" title={s.scanPay.title}>
        <AppText variant="bodyLarge">{s.scanPay.opening}</AppText>
      </Screen>
    );
  }
  if (step.kind === 'ask') {
    const amount = formatRupees(step.amountPaise);
    const showFallback =
      step.outcome === 'failure' || step.outcome === 'unknown';
    return (
      <AskScreen
        amount={amount}
        step={step}
        showFallback={showFallback}
        busy={busy}
        onAnswer={paid => run(() => pay.answer(step.id, paid))}
        onCopyUpiId={pay.copyUpiId}
      />
    );
  }
  if (step.kind === 'done') {
    const p = step.payment;
    return (
      <Screen
        testID="scan-pay"
        title={s.scanPay.added(formatRupees(p.amountPaise), p.bucketName)}
        footer={
          <View style={styles.gap}>
            <Button
              testID="scan-done"
              label={s.scanPay.done}
              onPress={onBack}
            />
            <Button
              testID="scan-another"
              variant="secondary"
              label={s.scanPay.scanAnother}
              onPress={pay.restart}
            />
          </View>
        }
      >
        <AppText testID="scan-confirm-note" variant="bodyLarge">
          {p.status === 'matched'
            ? s.scanPay.matched
            : pay.smsOn
            ? s.scanPay.waitingSms
            : s.scanPay.smsOff}
        </AppText>
      </Screen>
    );
  }
  return (
    <Screen
      testID="scan-pay"
      title={s.scanPay.title}
      subtitle={s.scanPay.intro}
      onBack={onBack}
      footer={
        <View style={styles.gap}>
          <Button
            testID="scan-qr"
            label={s.scanPay.scan}
            disabled={busy}
            onPress={() => run(pay.scan)}
          />
          <Button
            testID="scan-gallery"
            variant="secondary"
            label={s.scanPay.fromGallery}
            disabled={busy}
            onPress={() => run(pay.scanFromGallery)}
          />
        </View>
      }
    >
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.scanPay.safety}
      </AppText>
      {problem}
      {pay.problem === 'camera_denied' ? (
        <Button
          testID="scan-open-settings"
          variant="secondary"
          label={s.scanPay.openSettings}
          onPress={pay.openSettings}
        />
      ) : null}
      <AppText variant="titleMedium">{s.scanPay.recent}</AppText>
      {pay.recent.length === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.scanPay.noRecent}
        </AppText>
      ) : (
        <Card style={styles.gap}>
          {pay.recent.map(p => (
            <PaymentRow
              key={p.id}
              payment={p}
              s={s}
              busy={busy}
              onAnswer={paid => run(() => pay.answer(p.id, paid))}
            />
          ))}
        </Card>
      )}
    </Screen>
  );
}

function AskScreen({
  amount,
  step,
  showFallback,
  busy,
  onAnswer,
  onCopyUpiId,
}: {
  amount: string;
  step: {
    id: number;
    payeeName: string | null;
    payeeAddress: string | null;
    outcome: 'success' | 'failure' | 'submitted' | 'unknown' | 'no_app';
  };
  showFallback: boolean;
  busy: boolean;
  onAnswer: (paid: boolean) => void;
  onCopyUpiId: (upiId: string) => void;
}): React.JSX.Element {
  const s = useStrings();
  const [copied, setCopied] = useState(false);

  return (
    <Screen
      testID="scan-pay"
      title={s.scanPay.didYouPay(amount, step.payeeName ?? s.scanPay.unnamed)}
      footer={
        <View style={styles.gap}>
          <Button
            testID="scan-paid"
            label={s.scanPay.yesPaid}
            disabled={busy}
            onPress={() => onAnswer(true)}
          />
          <Button
            testID="scan-not-paid"
            variant="secondary"
            label={s.scanPay.notPaid}
            disabled={busy}
            onPress={() => onAnswer(false)}
          />
        </View>
      }
    >
      <AppText testID="scan-app-said" variant="bodyLarge">
        {s.scanPay.appSaid[step.outcome]}
      </AppText>
      {showFallback ? (
        <AppText
          testID="scan-direct-fallback"
          variant="bodyMedium"
          color="onSurfaceVariant"
        >
          {s.scanPay.directFallback}
        </AppText>
      ) : null}
      {showFallback && step.payeeAddress ? (
        <Card style={styles.gap}>
          <AppText testID="scan-upi-id" variant="bodyMedium">
            {s.scanPay.upiId(step.payeeAddress)}
          </AppText>
          <Button
            testID="scan-copy-upi"
            variant="secondary"
            label={copied ? s.scanPay.copiedUpiId : s.scanPay.copyUpiId}
            onPress={() => {
              onCopyUpiId(step.payeeAddress!);
              setCopied(true);
            }}
          />
        </Card>
      ) : null}
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.scanPay.safety}
      </AppText>
    </Screen>
  );
}

/** Amount, bucket and the budget check, before the UPI app opens. */
function Details({
  qr,
  payeeAddress,
  onCopyUpiId,
  buckets,
  spendLeft,
  fundedCapPaise,
  check,
  busy,
  problem,
  onBack,
  onPay,
}: {
  qr: { payeeName: string | null; amountPaise: number | null };
  payeeAddress: string | null;
  onCopyUpiId: (upiId: string) => void;
  buckets: PayBucket[];
  spendLeft: number;
  fundedCapPaise: number | null;
  check: (price: number) => Promise<Afford | null>;
  busy: boolean;
  problem: React.ReactNode;
  onBack: () => void;
  onPay: (amountPaise: number, bucket: PayBucket) => void;
}): React.JSX.Element {
  const s = useStrings();
  const options = unique(buckets);
  const [copied, setCopied] = useState(false);
  const [amount, setAmount] = useState(
    qr.amountPaise === null ? '' : paiseToInput(qr.amountPaise),
  );
  const [bucketName, setBucketName] = useState<string | null>(null);
  const bucket =
    options.find(b => b.name === bucketName) ??
    options.find(b => b.kind === 'spend') ??
    options[0];
  const paise = qr.amountPaise ?? parseRupees(amount);
  const preview = useBudgetCheck(paise, bucket, check);
  const fixed = qr.amountPaise !== null;

  return (
    <Screen
      testID="scan-pay"
      title={s.scanPay.payTo(qr.payeeName ?? s.scanPay.unnamed)}
      onBack={onBack}
      footer={
        <Button
          testID="scan-pay-now"
          label={
            paise !== null && paise > 0
              ? s.scanPay.pay(formatRupees(paise))
              : s.scanPay.payNoAmount
          }
          disabled={busy || bucket === undefined}
          onPress={() => {
            if (bucket !== undefined) {
              onPay(paise ?? 0, bucket);
            }
          }}
        />
      }
    >
      <TextField
        testID="scan-amount"
        label={s.scanPay.amount}
        prefix={s.common.rupee}
        value={amount}
        onChangeText={setAmount}
        editable={!fixed}
        keyboardType="decimal-pad"
      />
      {fixed ? (
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.scanPay.amountFixed}
        </AppText>
      ) : null}
      {options.length > 1 ? (
        <View style={styles.gap}>
          <AppText variant="labelLarge">{s.scanPay.fromBucket}</AppText>
          <View style={styles.chips}>
            {options.map(b => (
              <Chip
                key={b.name}
                testID={`scan-bucket-${b.name}`}
                label={b.name}
                selected={b.name === bucket?.name}
                onPress={() => setBucketName(b.name)}
              />
            ))}
          </View>
        </View>
      ) : null}
      {preview ? (
        <Card style={styles.gap}>
          <AppText
            testID="scan-verdict"
            variant="titleMedium"
            color={preview.verdict === 'ok' ? 'primary' : 'warning'}
          >
            {s.home.verdict[preview.verdict]}
          </AppText>
          <AppText testID="scan-spend-change" variant="bodyLarge">
            {s.scanPay.spendChange(
              formatRupees(spendLeft),
              formatRupees(preview.spendLeftAfter),
            )}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.dailyChange(
              formatRupees(preview.dailyBefore),
              formatRupees(preview.dailyAfter),
            )}
          </AppText>
          {fundedCapPaise !== null ? (
            <AppText
              testID="scan-funded-note"
              variant="bodyMedium"
              color="onSurfaceVariant"
            >
              {s.ask.afford.fundedLimitNote(formatRupees(fundedCapPaise))}
            </AppText>
          ) : null}
        </Card>
      ) : bucket !== undefined && bucket.kind !== 'spend' ? (
        <AppText testID="scan-not-spend" variant="bodyMedium">
          {s.scanPay.notFromSpend(bucket.name)}
        </AppText>
      ) : null}
      {problem}
      {payeeAddress ? (
        <Card style={styles.gap}>
          <AppText testID="scan-upi-id" variant="bodyMedium">
            {s.scanPay.upiId(payeeAddress)}
          </AppText>
          <Button
            testID="scan-copy-upi"
            variant="secondary"
            label={copied ? s.scanPay.copiedUpiId : s.scanPay.copyUpiId}
            onPress={() => {
              onCopyUpiId(payeeAddress);
              setCopied(true);
            }}
          />
        </Card>
      ) : null}
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.scanPay.safety}
      </AppText>
    </Screen>
  );
}

function PaymentRow({
  payment,
  s,
  busy,
  onAnswer,
}: {
  payment: ScanPayment;
  s: Strings;
  busy: boolean;
  onAnswer: (paid: boolean) => void;
}): React.JSX.Element {
  return (
    <View testID={`scan-payment-${payment.id}`} style={styles.gap}>
      <View style={styles.row}>
        <View style={styles.rowText}>
          <AppText variant="bodyLarge">
            {payment.payeeName ?? s.scanPay.unnamed}
          </AppText>
          <AppText
            testID={`scan-status-${payment.id}`}
            variant="labelMedium"
            color={
              payment.status === 'matched' ? 'primary' : 'onSurfaceVariant'
            }
          >
            {`${payment.bucketName} · ${s.scanPay.status[payment.status]}`}
          </AppText>
        </View>
        <AppText variant="bodyLarge">
          {formatRupees(payment.amountPaise)}
        </AppText>
      </View>
      {payment.status === 'opened' ? (
        <View style={styles.row}>
          <Button
            testID={`scan-paid-${payment.id}`}
            variant="secondary"
            label={s.scanPay.yesPaid}
            disabled={busy}
            onPress={() => onAnswer(true)}
          />
          <Button
            testID={`scan-not-paid-${payment.id}`}
            variant="text"
            label={s.scanPay.notPaid}
            disabled={busy}
            onPress={() => onAnswer(false)}
          />
        </View>
      ) : null}
    </View>
  );
}

/** One bucket per name: the buckets a payment can come from. */
function unique(buckets: PayBucket[]): PayBucket[] {
  const seen = new Set<string>();
  return buckets.filter(b => !seen.has(b.name) && seen.add(b.name));
}

const styles = StyleSheet.create({
  gap: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowText: { flex: 1 },
});
