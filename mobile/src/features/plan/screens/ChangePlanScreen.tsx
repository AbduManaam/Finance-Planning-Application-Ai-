import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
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
import { monthLabel, ruleName } from '../components/text';
import {
  useChangePlan,
  type ChangePreview,
  type PlanChoice,
} from '../hooks/useChangePlan';
import { usePlan, type GoalDate, type Kind } from '../hooks/usePlan';

/** "15 Jan" for a day. */
export function dayLabel(s: Strings, day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${s.goal.months[m - 1]}`;
}

/**
 * Change the plan (FR-45–FR-48): right now, from next month, or from a month
 * up to a year ahead. The before → after is shown first and nothing is saved
 * until Apply.
 */
export function ChangePlanScreen({
  choice,
  onBack,
  onDone,
}: {
  choice: PlanChoice;
  onBack: () => void;
  onDone: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const plan = usePlan();
  const change = useChangePlan(choice);
  const [picking, setPicking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { when, months, preview } = change;
  const next = months[0];
  const from = change.from ? ruleName(s, change.from) : '';

  const apply = async () => {
    setBusy(true);
    const r = await change.apply();
    setBusy(false);
    if (r.kind === 'saved') {
      onDone();
    } else if (r.kind === 'alreadyChangedToday') {
      setMessage(s.plan.alreadyChangedToday(dayLabel(s, r.nextAllowedOn)));
    } else {
      setMessage(s.change.notSaved);
    }
  };

  return (
    <Screen
      testID="change-plan"
      title={s.change.title}
      subtitle={s.change.fromTo(from, choice.name)}
      onBack={onBack}
      footer={
        <View style={styles.footer}>
          {message ? (
            <AppText
              testID="change-message"
              variant="bodyMedium"
              color="error"
              accessibilityLiveRegion="polite"
            >
              {message}
            </AppText>
          ) : null}
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.change.nothingYet}
          </AppText>
          <Button
            testID="apply"
            label={s.change.apply}
            disabled={preview === null || busy}
            onPress={apply}
          />
        </View>
      }
    >
      <AppText variant="titleMedium">{s.change.whenTitle}</AppText>
      <View style={styles.chips}>
        {change.nowAllowed ? (
          <Chip
            testID="when-now"
            label={s.change.now}
            selected={when.kind === 'now'}
            onPress={() => {
              setPicking(false);
              change.setWhen({ kind: 'now' });
            }}
          />
        ) : null}
        <Chip
          testID="when-next"
          label={s.change.nextMonth(monthLabel(s, next))}
          selected={when.kind === 'month' && when.month === next}
          onPress={() => {
            setPicking(false);
            change.setWhen({ kind: 'month', month: next });
          }}
        />
        <Chip
          testID="when-pick"
          label={s.change.pickMonth}
          selected={picking || (when.kind === 'month' && when.month !== next)}
          onPress={() => setPicking(true)}
        />
      </View>
      {change.loading || change.nowAllowed ? null : (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.change.nowNotAllowed}
        </AppText>
      )}
      {picking ? (
        <View style={styles.chips}>
          {months.slice(1).map(m => (
            <Chip
              key={m}
              testID={`month-${m}`}
              label={monthLabel(s, m)}
              selected={when.kind === 'month' && when.month === m}
              onPress={() => change.setWhen({ kind: 'month', month: m })}
            />
          ))}
        </View>
      ) : null}
      {change.failed ? (
        <AppText variant="bodyLarge" color="error">
          {s.change.failed}
        </AppText>
      ) : preview ? (
        <Preview
          preview={preview}
          now={when.kind === 'now'}
          goalNames={plan.goals.map(g => g.name)}
          replaces={
            when.kind === 'now' || change.replaces === null
              ? null
              : change.replaces
          }
        />
      ) : null}
    </Screen>
  );
}

function Preview({
  preview,
  now,
  goalNames,
  replaces,
}: {
  preview: ChangePreview;
  now: boolean;
  goalNames: string[];
  replaces: string | null;
}): React.JSX.Element {
  const s = useStrings();
  const moved = (['spend', 'invest', 'save'] as Kind[]).filter(
    k => preview.moves !== null && preview.moves[k] !== 0,
  );
  return (
    <Card testID="change-preview" style={styles.card}>
      <AppText variant="titleMedium">{s.change.beforeAfter}</AppText>
      <Row
        label={now ? s.change.spendLeftNow : s.change.spendMonth}
        testID="change-spend"
        value={s.change.row(
          formatRupees(preview.spendBefore),
          formatRupees(preview.spendAfter),
        )}
      />
      <Row
        label={s.change.safeDaily}
        testID="change-daily"
        value={s.change.row(
          formatRupees(preview.dailyBefore),
          formatRupees(preview.dailyAfter),
        )}
      />
      {moved.map(k => (
        <AppText key={k} testID={`change-move-${k}`} variant="bodyMedium">
          {s.change.moved(
            s.plan.kinds[k],
            signed(preview.moves ? preview.moves[k] : 0),
          )}
        </AppText>
      ))}
      {now ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.change.restOfMonth}
        </AppText>
      ) : null}
      {preview.overLimit > 0 ? (
        <AppText testID="change-over" variant="bodyMedium" color="warning">
          {s.change.overLimit(formatRupees(preview.overLimit))}
        </AppText>
      ) : null}
      {goalNames.length > 0 ? (
        <>
          <AppText variant="titleMedium">{s.change.goalDates}</AppText>
          {goalNames.map((name, i) => (
            <Row
              key={`${name}-${i}`}
              label={name}
              testID={`change-goal-${i}`}
              value={s.change.row(
                goalWhen(s, preview.goalsBefore[i]),
                goalWhen(s, preview.goalsAfter[i]),
              )}
            />
          ))}
        </>
      ) : null}
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.change.startsOn(dayLabel(s, preview.startsOn))}
      </AppText>
      {replaces ? (
        <AppText testID="change-replaces" variant="bodyMedium" color="warning">
          {s.change.replaces(dayLabel(s, replaces))}
        </AppText>
      ) : null}
    </Card>
  );
}

/** "+₹958" or "−₹958": a sign for a move, the amount as the engine gave it. */
function signed(paise: number): string {
  const text = formatRupees(paise);
  return paise > 0 ? `+${text}` : text;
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

function Row({
  label,
  value,
  testID,
}: {
  label: string;
  value: string;
  testID: string;
}): React.JSX.Element {
  return (
    <View style={styles.row}>
      <AppText
        variant="bodyMedium"
        color="onSurfaceVariant"
        style={styles.label}
      >
        {label}
      </AppText>
      <AppText testID={testID} variant="titleMedium">
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.md,
  },
  label: { flex: 1 },
  footer: { gap: spacing.sm },
});
