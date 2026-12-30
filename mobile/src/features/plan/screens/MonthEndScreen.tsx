import React, { useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { useStrings, type Strings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { monthLabel } from '../components/text';
import { useMonthEnd } from '../hooks/useMonthEnd';
import {
  monthCard,
  monthReport,
  reportFileName,
  useMonthShare,
  type Sharer,
  type ShareGoal,
} from '../hooks/useMonthShare';
import { usePlan, type GoalDate } from '../hooks/usePlan';

const CATEGORY_KEYS = [
  'food',
  'travel',
  'shopping',
  'bills',
  'health',
  'other',
] as const;

function categoryName(s: Strings, key: string): string {
  return (CATEGORY_KEYS as readonly string[]).includes(key)
    ? s.home.categories[key as (typeof CATEGORY_KEYS)[number]]
    : s.monthEnd.other;
}

function goalWhen(s: Strings, d: GoalDate | undefined): string {
  if (!d) {
    return '';
  }
  if (d.alreadyReached) {
    return s.plan.alreadyThere;
  }
  return d.reachable ? monthLabel(s, d.readyBy) : s.plan.notWithinYears;
}

/** The month that just ended (FR-51, FR-52, FR-53). Nothing is saved before Close. */
export function MonthEndScreen({
  onBack,
  onDone,
  sharer,
}: {
  onBack: () => void;
  onDone: () => void;
  /** The phone's share sheet unless a test gives another. */
  sharer?: Sharer;
}): React.JSX.Element {
  const s = useStrings();
  const plan = usePlan();
  const month = useMonthEnd();
  const share = useMonthShare(sharer);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const { review, rollover, goal } = month;

  if (month.loading) {
    return <Screen testID="month-end" onBack={onBack} />;
  }
  if (month.failed || month.none || month.closed || review === null) {
    const text = month.failed
      ? s.monthEnd.failed
      : month.closed
      ? s.monthEnd.alreadyClosed
      : s.monthEnd.none;
    return (
      <Screen testID="month-end" onBack={onBack}>
        <AppText
          testID="month-end-message"
          variant="bodyLarge"
          color={month.failed ? 'error' : 'onSurface'}
        >
          {text}
        </AppText>
      </Screen>
    );
  }
  const [, m] = review.cycle.scheduled.split('-').map(Number);
  const name = s.goal.monthsLong[m - 1];
  const over = review.unspent < 0;

  const goals: ShareGoal[] = plan.goals.map((g, i) => ({
    name: g.name,
    before: goalWhen(s, review.goalsBefore[i]),
    after: goalWhen(s, review.goalsAfter[i]),
  }));

  const shareCard = async () => {
    const ok = await share.card(
      monthCard(s, review, goals),
      s.monthEnd.shareVia,
    );
    if (!ok) {
      // No picture sharing on this build: the same words as plain text.
      await Share.share({
        message: s.monthEnd.shareText(name, review.percentSpent),
      }).catch(() => {});
    }
  };

  const shareReport = async () => {
    const ok = await share.report(
      monthReport(s, review, goals, key => categoryName(s, key)),
      reportFileName(review),
      s.monthEnd.shareVia,
    );
    setShareFailed(!ok);
  };

  const close = async () => {
    setBusy(true);
    const ok = await month.close();
    setBusy(false);
    setFailed(!ok);
    if (ok) {
      onDone();
    }
  };

  return (
    <Screen
      testID="month-end"
      title={s.monthEnd.title(name)}
      onBack={onBack}
      footer={
        <View style={styles.footer}>
          {failed ? (
            <AppText variant="bodyMedium" color="error">
              {s.monthEnd.notSaved}
            </AppText>
          ) : null}
          <Button
            testID="close-month"
            label={s.monthEnd.close}
            disabled={rollover === null || busy}
            onPress={close}
          />
          <Button
            testID="share-month"
            variant="text"
            label={s.monthEnd.share}
            onPress={shareCard}
          />
          <Button
            testID="share-report"
            variant="text"
            label={s.monthEnd.shareReport}
            onPress={shareReport}
          />
          {shareFailed ? (
            <AppText
              testID="share-failed"
              variant="bodyMedium"
              color="error"
              accessibilityLiveRegion="polite"
            >
              {s.monthEnd.shareFailed}
            </AppText>
          ) : null}
        </View>
      }
    >
      <Card style={styles.card}>
        <AppText testID="month-spent" variant="titleMedium">
          {s.monthEnd.spentOfPlan(
            formatRupees(review.spent),
            formatRupees(review.spendPlan),
            review.percentSpent,
          )}
        </AppText>
        <AppText
          testID="month-left"
          variant="bodyLarge"
          color={over ? 'warning' : 'primary'}
        >
          {over
            ? s.monthEnd.overBy(formatRupees(-review.unspent))
            : s.monthEnd.leftOver(formatRupees(review.unspent))}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.monthEnd.toGoals(formatRupees(review.toGoals))}
        </AppText>
        {review.goalsRecorded !== null ? (
          <AppText
            testID="month-goals-recorded"
            variant="bodyMedium"
            color="onSurfaceVariant"
          >
            {review.goalsMissed > 0
              ? s.monthEnd.goalsRecorded(
                  formatRupees(review.goalsRecorded),
                  formatRupees(review.toGoals),
                  formatRupees(review.goalsMissed),
                )
              : s.monthEnd.goalsRecordedExact(
                  formatRupees(review.goalsRecorded),
                  formatRupees(review.toGoals),
                )}
          </AppText>
        ) : null}
        {review.historicalInputsQualified ? (
          <AppText
            testID="month-history-note"
            variant="labelMedium"
            color="onSurfaceVariant"
          >
            {review.incomeFromCycleRecord
              ? s.monthEnd.historyQualifiedSalary
              : s.monthEnd.historyQualifiedCurrent}
          </AppText>
        ) : null}
      </Card>

      <AppText variant="titleMedium">{s.monthEnd.whereItWent}</AppText>
      {review.categories.length === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.monthEnd.noSpends}
        </AppText>
      ) : (
        <Card style={styles.card}>
          {review.categories.map(c => (
            <View key={c.key} style={styles.row}>
              <AppText variant="bodyLarge" style={styles.grow}>
                {categoryName(s, c.key)}
              </AppText>
              <AppText testID={`category-${c.key}`} variant="titleMedium">
                {formatRupees(c.total)}
              </AppText>
            </View>
          ))}
        </Card>
      )}

      <AppText variant="titleMedium">{s.monthEnd.tipTitle}</AppText>
      <AppText testID="month-tip" variant="bodyLarge">
        {s.monthEnd.tips[review.tip]}
      </AppText>

      <AppText variant="titleMedium">{s.monthEnd.rolloverTitle}</AppText>
      {over || review.unspent === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.monthEnd.nothingToRoll}
        </AppText>
      ) : (
        <>
          <View style={styles.chips}>
            <Chip
              testID="rollover-save"
              label={s.monthEnd.toSave}
              selected={month.rolloverTo === 'save'}
              onPress={() => month.setRolloverTo('save')}
            />
            <Chip
              testID="rollover-next"
              label={s.monthEnd.toNextSpend}
              selected={month.rolloverTo === 'next_spend'}
              onPress={() => month.setRolloverTo('next_spend')}
            />
          </View>
          {rollover ? (
            <>
              <AppText testID="rollover-effect" variant="bodyMedium">
                {rollover.toNextSpend > 0
                  ? s.monthEnd.toNext(formatRupees(rollover.toNextSpend))
                  : goal && month.rolloverConfirmed && month.canCreditRollover
                  ? s.monthEnd.toGoal(formatRupees(rollover.toSave), goal.name)
                  : goal && month.canCreditRollover
                  ? s.monthEnd.savedAfterConfirm(
                      formatRupees(rollover.toSave),
                      goal.name,
                    )
                  : s.monthEnd.toSaveOnly(formatRupees(rollover.toSave))}
              </AppText>
              {month.rolloverTo === 'save' && rollover.toSave > 0 && goal ? (
                month.canCreditRollover ? (
                  <>
                    <Chip
                      testID="rollover-confirm-saved"
                      label={s.monthEnd.confirmSetAside(
                        formatRupees(rollover.toSave),
                        goal.name,
                      )}
                      selected={month.rolloverConfirmed}
                      onPress={() =>
                        month.setRolloverConfirmed(!month.rolloverConfirmed)
                      }
                    />
                    <AppText variant="bodyMedium" color="onSurfaceVariant">
                      {s.monthEnd.confirmHint}
                    </AppText>
                  </>
                ) : (
                  <AppText
                    testID="rollover-over-target-note"
                    variant="bodyMedium"
                    color="onSurfaceVariant"
                  >
                    {s.monthEnd.overTargetNote(
                      formatRupees(rollover.toSave),
                      goal.name,
                    )}
                  </AppText>
                )
              ) : null}
            </>
          ) : null}
        </>
      )}

      {plan.goals.length > 0 ? (
        <>
          <AppText variant="titleMedium">{s.monthEnd.goalDates}</AppText>
          <Card style={styles.card}>
            {plan.goals.map((g, i) => (
              <View key={g.id} style={styles.row}>
                <AppText variant="bodyLarge" style={styles.grow}>
                  {g.name}
                </AppText>
                <AppText testID={`month-goal-${i}`} variant="titleMedium">
                  {s.change.row(
                    goalWhen(s, review.goalsBefore[i]),
                    goalWhen(s, review.goalsAfter[i]),
                  )}
                </AppText>
              </View>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  grow: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  footer: { gap: spacing.sm },
});
