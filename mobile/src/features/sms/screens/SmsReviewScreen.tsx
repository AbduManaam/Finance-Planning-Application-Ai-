import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Button, Card, Screen, spacing } from '../../../ui';
import {
  SmsItemCard,
  useItemTitle,
  type SmsBucket,
  type SmsIncome,
} from '../components/SmsItemCard';
import {
  useSmsInbox,
  type SmsAnswer,
  type SmsItem,
} from '../hooks/useSmsInbox';

/**
 * Bank SMS waiting for the user (UC-2, FR-27–FR-31), then recent answers
 * with Undo. Opened from Home or from a notification.
 */
export function SmsReviewScreen({
  buckets,
  incomes,
  salaryDue,
  onStartMonth,
  onBack,
}: {
  /** The plan's buckets as Home shows them. */
  buckets: SmsBucket[];
  incomes: SmsIncome[];
  /** Home's salary question is open (FR-37, FR-38). */
  salaryDue: boolean;
  onStartMonth: () => Promise<boolean>;
  onBack: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const inbox = useSmsInbox();
  const [busy, setBusy] = useState(false);
  const [salaryIn, setSalaryIn] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  const answer = async (item: SmsItem, a: SmsAnswer) => {
    setBusy(true);
    try {
      const ok = await inbox.answer(item, a);
      if (
        ok &&
        a.kind === 'income' &&
        incomes.find(i => i.id === a.incomeSourceId)?.salary
      ) {
        setSalaryIn(true);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen testID="sms-review" title={s.sms.reviewTitle} onBack={onBack}>
      {salaryIn && salaryDue ? (
        <Card testID="sms-salary" style={styles.card}>
          <AppText variant="bodyLarge">{s.sms.salaryIn}</AppText>
          <Button
            testID="sms-start-month"
            variant="secondary"
            label={s.home.startMonth}
            onPress={async () => {
              const ok = await onStartMonth();
              setStartFailed(!ok);
              if (ok) {
                setSalaryIn(false);
              }
            }}
          />
          {startFailed ? (
            <AppText variant="bodyMedium" color="error">
              {s.home.startFailed}
            </AppText>
          ) : null}
        </Card>
      ) : null}
      {inbox.failed ? (
        <AppText
          testID="sms-failed"
          variant="bodyMedium"
          color="error"
          accessibilityLiveRegion="polite"
        >
          {s.sms.notSaved}
        </AppText>
      ) : null}
      {!inbox.loading && inbox.waiting.length === 0 ? (
        <AppText
          testID="sms-empty"
          variant="bodyLarge"
          color="onSurfaceVariant"
        >
          {s.sms.empty}
        </AppText>
      ) : null}
      {inbox.waiting.map(item => (
        <SmsItemCard
          key={item.id}
          item={item}
          buckets={buckets}
          incomes={incomes}
          busy={busy}
          onAnswer={a => answer(item, a)}
        />
      ))}
      {inbox.unsorted > 0 ? (
        <AppText
          testID="sms-unsorted"
          variant="bodyMedium"
          color="onSurfaceVariant"
        >
          {s.sms.unsorted(inbox.unsorted)}
        </AppText>
      ) : null}
      {inbox.answered.length > 0 ? (
        <>
          <AppText variant="titleMedium" accessibilityRole="header">
            {s.sms.answeredTitle}
          </AppText>
          <Card style={styles.card}>
            {inbox.answered.map(item => (
              <AnsweredRow
                key={item.id}
                item={item}
                busy={busy}
                onUndo={() => answer(item, { kind: 'undo' })}
              />
            ))}
          </Card>
        </>
      ) : null}
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {s.sms.privacy}
      </AppText>
    </Screen>
  );
}

function AnsweredRow({
  item,
  busy,
  onUndo,
}: {
  item: SmsItem;
  busy: boolean;
  onUndo: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const title = useItemTitle(item);
  const what =
    item.status === 'tracked'
      ? s.sms.answers.tracked(item.spend?.bucketName ?? '')
      : item.status === 'ignored' ||
        item.status === 'income' ||
        item.status === 'not_in_plan' ||
        item.status === 'done'
      ? s.sms.answers[item.status]
      : '';
  return (
    <View testID={`sms-answered-${item.id}`} style={styles.row}>
      <View style={styles.grow}>
        <AppText variant="bodyLarge">{title}</AppText>
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {what}
        </AppText>
      </View>
      {item.status !== 'done' ? (
        <Button
          testID={`sms-undo-${item.id}`}
          variant="text"
          label={s.sms.undo}
          disabled={busy}
          onPress={onUndo}
          style={styles.undo}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  grow: { flex: 1 },
  undo: { width: 'auto' },
});
