import React from 'react';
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

/** "10 December" for "2026-12-10". */
export function useDayLabel(): (date: string) => string {
  const s = useStrings();
  return date => {
    const [, m, d] = date.split('-').map(Number);
    return `${d} ${s.goal.monthsLong[m - 1]}`;
  };
}

/** "December" for "2026-12-10". */
export function useMonthLabel(): (date: string) => string {
  const s = useStrings();
  return date => s.goal.monthsLong[Number(date.split('-')[1]) - 1];
}

/** "10 December · A/c ··1234" */
export function useItemLine(item: SmsItem): string {
  const s = useStrings();
  const day = useDayLabel()(item.sentOn);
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
        {item.instrument === 'credit_card' ? (
          <AppText
            testID={`${id}-instrument`}
            variant="labelMedium"
            color="onSurfaceVariant"
          >
            {s.sms.creditCardTag}
          </AppText>
        ) : item.instrument === 'atm' ? (
          <AppText
            testID={`${id}-instrument`}
            variant="labelMedium"
            color="onSurfaceVariant"
          >
            {s.sms.atmTag}
          </AppText>
        ) : null}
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
            onPress={() => onAnswer({ kind: 'notInPlan', always: false })}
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
          {item.counterparty ? (
            <Button
              testID={`${id}-never`}
              variant="text"
              label={s.sms.neverCount(item.counterparty)}
              disabled={busy}
              onPress={() => onAnswer({ kind: 'notInPlan', always: true })}
            />
          ) : null}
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
          {item.instrument === 'atm' ? (
            <Button
              testID={`${id}-wallet`}
              variant="secondary"
              label={s.sms.moveToWallet}
              disabled={busy}
              onPress={() => onAnswer({ kind: 'moveToWallet' })}
            />
          ) : null}
          <Button
            testID={`${id}-dont-track`}
            variant="text"
            label={s.sms.dontTrack}
            disabled={busy}
            onPress={() => onAnswer({ kind: 'dontTrack', always: false })}
          />
          {item.counterparty ? (
            <Button
              testID={`${id}-never`}
              variant="text"
              label={s.sms.neverTrack(item.counterparty)}
              disabled={busy}
              onPress={() => onAnswer({ kind: 'dontTrack', always: true })}
            />
          ) : null}
        </View>
      )}
    </Card>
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
