import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  Screen,
  spacing,
} from '../../../ui';
import {
  SmsItemCard,
  useDayLabel,
  useItemLine,
  useItemTitle,
  useMonthLabel,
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
  onConfirmSalary,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: {
  /** The plan's buckets as Home shows them. */
  buckets: SmsBucket[];
  incomes: SmsIncome[];
  /** Home's salary question is open (FR-37, FR-38). */
  salaryDue: boolean;
  onStartMonth: () => Promise<boolean>;
  onConfirmSalary?: (amountPaise: number, clear: () => void) => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const inbox = useSmsInbox();
  const [busy, setBusy] = useState(false);
  const [salaryIn, setSalaryIn] = useState<number | null>(null);
  const [startFailed, setStartFailed] = useState(false);
  const dayLabel = useDayLabel();
  const monthLabel = useMonthLabel();
  const tracked = inbox.lastTracked;

  const answer = async (item: SmsItem, a: SmsAnswer) => {
    setBusy(true);
    try {
      const ok = await inbox.answer(item, a);
      if (
        ok &&
        a.kind === 'income' &&
        (inbox.monthStart === null || item.sentOn >= inbox.monthStart) &&
        incomes.find(i => i.id === a.incomeSourceId)?.salary
      ) {
        setSalaryIn(item.amountPaise);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="sms-review"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={s.sms.reviewTitle}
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
      {salaryIn !== null && salaryDue ? (
        <Card testID="sms-salary" style={styles.card}>
          <AppText variant="bodyLarge">{s.sms.salaryIn}</AppText>
          <Button
            testID="sms-start-month"
            variant="secondary"
            label={s.home.startMonth}
            onPress={async () => {
              if (onConfirmSalary) {
                onConfirmSalary(salaryIn, () => setSalaryIn(null));
                return;
              }
              const ok = await onStartMonth();
              setStartFailed(!ok);
              if (ok) {
                setSalaryIn(null);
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
      {tracked ? (
        <AppText
          testID="sms-tracked"
          variant="bodyMedium"
          accessibilityLiveRegion="polite"
        >
          {s.sms.addedTo(tracked.bucket, dayLabel(tracked.item.sentOn))}
          {inbox.monthStart !== null && tracked.item.sentOn < inbox.monthStart
            ? ` ${s.sms.countsIn(monthLabel(tracked.item.sentOn))}`
            : ''}
        </AppText>
      ) : null}
      {inbox.older.length > 0 && inbox.monthStart !== null ? (
        <Card testID="sms-older" style={styles.card}>
          <AppText variant="bodyLarge">
            {s.sms.olderTitle(inbox.older.length, dayLabel(inbox.monthStart))}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.sms.olderBody}
          </AppText>
          <Button
            testID="sms-skip-older"
            variant="secondary"
            label={s.sms.skipOlder}
            disabled={busy}
            onPress={async () => {
              setBusy(true);
              try {
                await inbox.skipOlder();
              } finally {
                setBusy(false);
              }
            }}
          />
        </Card>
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
      {inbox.unsortedItems.length > 0 ? (
        <View testID="sms-unsorted-list" style={styles.card}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {s.sms.unsortedTitle}
          </AppText>
          {inbox.unsortedItems.map(item => (
            <UnsortedRow
              key={item.id}
              item={item}
              busy={busy}
              onDismiss={() => answer(item, { kind: 'dismissUnsorted' })}
            />
          ))}
        </View>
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

function UnsortedRow({
  item,
  busy,
  onDismiss,
}: {
  item: SmsItem;
  busy: boolean;
  onDismiss: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const line = useItemLine(item);
  return (
    <Card testID={`sms-unsorted-${item.id}`} style={styles.card}>
      <View style={styles.row}>
        <View style={styles.grow}>
          <AppText variant="bodyLarge">{s.sms.unsortedItemTitle}</AppText>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {line}
          </AppText>
        </View>
        <Button
          testID={`sms-unsorted-dismiss-${item.id}`}
          variant="text"
          label={s.sms.unsortedDismiss}
          disabled={busy}
          onPress={onDismiss}
          style={styles.undo}
        />
      </View>
    </Card>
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
  const line = useItemLine(item);
  const what =
    item.status === 'tracked'
      ? s.sms.answers.tracked(item.spend?.bucketName ?? '')
      : item.status === 'ignored' ||
        item.status === 'income' ||
        item.status === 'not_in_plan' ||
        item.status === 'wallet' ||
        item.status === 'done'
      ? s.sms.answers[item.status]
      : '';
  return (
    <View testID={`sms-answered-${item.id}`} style={styles.row}>
      <View style={styles.grow}>
        <AppText variant="bodyLarge">{title}</AppText>
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {what} · {line}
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
