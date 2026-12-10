import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BucketKind } from '../../../core/store';
import { useStrings } from '../../../i18n';
import {
  AppText,
  BucketDot,
  Button,
  Card,
  Chip,
  formatRupees,
  spacing,
} from '../../../ui';
import type { SmsAnswer, SmsItem } from '../hooks/useSmsInbox';

export interface SmsBucket {
  name: string;
  kind: BucketKind;
}

export interface SmsIncome {
  id: number;
  name: string;
  /** A regular salary: answering with it can start the new month (FR-37). */
  salary: boolean;
}

/** "10 December · A/c ··1234" */
export function useItemLine(item: SmsItem): string {
  const s = useStrings();
  const [, m, d] = item.sentOn.split('-').map(Number);
  const day = `${d} ${s.goal.monthsLong[m - 1]}`;
  return item.accountLast4
    ? `${day} · ${s.sms.account(item.accountLast4)}`
    : day;
}

/** The headline for an item: what happened, how much, with whom. */
export function useItemTitle(item: SmsItem): string {
  const s = useStrings();
  const amount = formatRupees(item.amountPaise ?? 0);
  const who = item.counterparty;
  switch (item.kind) {
    case 'refund':
      return s.sms.refund(amount);
    case 'reversal':
      return s.sms.reversal(amount);
    case 'failed':
      return s.sms.failed(amount);
    default:
      if (item.direction === 'credit') {
        return who ? s.sms.creditFrom(amount, who) : s.sms.credit(amount);
      }
      return who ? s.sms.debitAt(amount, who) : s.sms.debit(amount);
  }
}

/**
 * One bank SMS waiting for the user. A tap on a bucket adds the spend
 * (UC-2); a credit waits for "what is it?" (FR-30); a refund or reversal
 * offers to undo the spend it belongs to (FR-31).
 */
export function SmsItemCard({
  item,
  buckets,
  incomes,
  busy,
  onAnswer,
}: {
  item: SmsItem;
  buckets: SmsBucket[];
  incomes: SmsIncome[];
  busy: boolean;
  onAnswer: (answer: SmsAnswer) => void;
}): React.JSX.Element {
  const s = useStrings();
  const title = useItemTitle(item);
  const line = useItemLine(item);
  const [always, setAlways] = useState(false);
  const id = `sms-item-${item.id}`;
  const undoes = item.kind !== 'normal' && item.spend !== null;
  const isCredit = item.direction === 'credit' && !undoes;

  return (
    <Card testID={id} style={styles.card}>
      <View style={styles.head}>
        <AppText
          testID={`${id}-title`}
          variant="titleMedium"
          style={styles.grow}
        >
          {title}
        </AppText>
        {item.status === 'later' ? (
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.sms.waitingTag}
          </AppText>
        ) : null}
      </View>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {line}
      </AppText>

      {undoes && item.spend ? (
        <View style={styles.actions}>
          <Button
            testID={`${id}-apply`}
            variant="secondary"
            label={
              item.kind === 'refund'
                ? s.sms.putBack(item.spend.bucketName)
                : s.sms.removeSpend(item.spend.bucketName)
            }
            disabled={busy}
            onPress={() => onAnswer({ kind: 'applyMatch' })}
          />
          <Button
            testID={`${id}-keep`}
            variant="text"
            label={s.sms.keepSpend}
            disabled={busy}
            onPress={() => onAnswer({ kind: 'dontTrack', always: false })}
          />
        </View>
      ) : isCredit ? (
        <View style={styles.actions}>
          <AppText variant="bodyMedium">{s.sms.whatIsIt}</AppText>
          <View style={styles.chips}>
            {incomes.map(income => (
              <Chip
                key={income.id}
                testID={`${id}-income-${income.id}`}
                label={s.sms.incomeFrom(income.name)}
                selected={false}
                onPress={() =>
                  busy ||
                  onAnswer({ kind: 'income', incomeSourceId: income.id })
                }
              />
            ))}
          </View>
          <Button
            testID={`${id}-not-in-plan`}
            variant="secondary"
            label={s.sms.notInPlan}
            disabled={busy}
            onPress={() => onAnswer({ kind: 'notInPlan', always })}
          />
          {item.status === 'pending' ? (
            <Button
              testID={`${id}-later`}
              variant="text"
              label={s.sms.later}
              disabled={busy}
              onPress={() => onAnswer({ kind: 'later' })}
            />
          ) : null}
          <AlwaysChip item={item} always={always} setAlways={setAlways} />
        </View>
      ) : (
        <View style={styles.actions}>
          <AppText variant="bodyMedium">{s.sms.whichBucket}</AppText>
          <View style={styles.chips}>
            {buckets.map(b => (
              <View key={`${b.kind}-${b.name}`} style={styles.bucket}>
                <BucketDot kind={b.kind} />
                <Chip
                  testID={`${id}-bucket-${b.name}`}
                  label={b.name}
                  selected={false}
                  onPress={() =>
                    busy ||
                    onAnswer({
                      kind: 'track',
                      bucket: { name: b.name, kind: b.kind },
                      category: null,
                    })
                  }
                />
              </View>
            ))}
          </View>
          <Button
            testID={`${id}-dont-track`}
            variant="text"
            label={s.sms.dontTrack}
            disabled={busy}
            onPress={() => onAnswer({ kind: 'dontTrack', always })}
          />
          <AlwaysChip item={item} always={always} setAlways={setAlways} />
        </View>
      )}
    </Card>
  );
}

/** "Always for ZUDIO": remember Don't track / Not part of my plan for this sender (app-spec §5A). */
function AlwaysChip({
  item,
  always,
  setAlways,
}: {
  item: SmsItem;
  always: boolean;
  setAlways: (v: boolean) => void;
}): React.JSX.Element | null {
  const s = useStrings();
  if (!item.counterparty) {
    return null;
  }
  return (
    <Chip
      testID={`sms-item-${item.id}-always`}
      label={s.sms.alwaysFor(item.counterparty)}
      selected={always}
      onPress={() => setAlways(!always)}
    />
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  actions: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  bucket: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
