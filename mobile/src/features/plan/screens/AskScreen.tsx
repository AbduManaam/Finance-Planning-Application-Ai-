import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useStrings, type Strings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  Screen,
  formatRupees,
  radius,
  spacing,
  typography,
  useColors,
} from '../../../ui';
import { monthLabel } from '../components/text';
import {
  useAsk,
  type Answer,
  type Chip as AskChip,
  type Note,
  type Question,
} from '../hooks/useAsk';
import { usePlan } from '../hooks/usePlan';

/** A routed question in the user's language (starters and "Show more"). */
function questionText(s: Strings, q: Question, firstGoal: string): string {
  const t = s.ask.starters;
  switch (q.intent) {
    case 'afford.today':
    case 'afford.one_off':
      return t[q.intent](formatRupees(q.amount ?? 0));
    case 'goal.ready_date':
    case 'goal.remaining':
      return t[q.intent](q.goal ?? firstGoal);
    case 'limit.today':
    case 'limit.week':
    case 'review.month_to_date':
    case 'bucket.left':
    case 'bill.next_due':
    case 'cycle.payday':
      return t[q.intent];
    default:
      return '';
  }
}

function dayLabel(s: Strings, day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${s.goal.monthsLong[m - 1]}`;
}

/** An answer in words: one template per intent family (FR-57). */
function answerLines(s: Strings, a: Answer): { head: string; lines: string[] } {
  const r = formatRupees;
  const t = s.ask;
  switch (a.kind) {
    case 'afford': {
      const lines: string[] = [];
      if (a.verdict === 'not_now') {
        lines.push(t.afford.overBy(r(-a.spendLeftAfter)));
      } else {
        lines.push(t.afford.daily(r(a.dailyBefore), r(a.dailyAfter)));
        lines.push(t.afford.spendLeftAfter(r(a.spendLeftAfter)));
        if (a.weekAfter !== null) {
          lines.push(t.afford.week(r(a.weekAfter.amount), a.weekAfter.days));
        }
      }
      if (a.fund !== null) {
        lines.push(t.afford.fund(r(a.fund.perMonth), a.fund.months));
        if (a.fund.shifts.length === 0) {
          lines.push(t.afford.noShift);
        }
        for (const g of a.fund.shifts) {
          lines.push(
            t.afford.shift(
              g.name,
              monthLabel(s, g.before),
              monthLabel(s, g.after),
            ),
          );
        }
      }
      return { head: t.afford[a.verdict](r(a.price)), lines };
    }
    case 'today':
      return { head: t.today(r(a.daily)), lines: [t.todayDetail(a.daysLeft)] };
    case 'week':
      return { head: t.week(r(a.amount), a.days), lines: [] };
    case 'monthToDate':
      return {
        head: t.monthToDate(r(a.spent), r(a.plan)),
        lines: [t.monthToDatePercent(a.percent)],
      };
    case 'spendLeft':
      return {
        head: t.spendLeft(r(a.spendLeft)),
        lines: [t.spendLeftDays(a.daysLeft)],
      };
    case 'goalDate':
      return {
        head: a.reached
          ? t.goalReached(a.name)
          : a.reachable
          ? t.goalDate(a.name, monthLabel(s, a.readyBy))
          : t.goalUnreachable(a.name),
        lines: [t.goalPerMonth(r(a.perMonth))],
      };
    case 'goalLeft':
      return {
        head: t.goalLeft(r(a.left), a.name),
        lines: a.reachable
          ? [t.goalLeftMonths(a.months, monthLabel(s, a.readyBy))]
          : [t.goalUnreachable(a.name)],
      };
    case 'noGoal':
      return { head: t.noGoal, lines: [] };
    case 'bill':
      return {
        head: t.bill(a.name, dayLabel(s, a.due)),
        lines: [t.billAmount(r(a.amount), a.days)],
      };
    case 'noBill':
      return { head: t.noBill, lines: [] };
    case 'payday':
      return {
        head: t.payday(dayLabel(s, a.date)),
        lines: [t.paydayDays(a.days)],
      };
    case 'refuse':
      return { head: t.refuse, lines: [] };
    case 'unknown':
      return { head: t.unknown, lines: [] };
    case 'notYet':
      return { head: t.notYet, lines: [] };
    case 'failed':
      return { head: t.failed, lines: [] };
  }
}

function noteText(s: Strings, n: Note): string {
  switch (n.kind) {
    case 'waited':
      return s.ask.waited;
    case 'bought':
      return s.ask.bought(
        formatRupees(n.amount),
        formatRupees(n.spendLeft),
        formatRupees(n.daily),
      );
    case 'notSaved':
      return s.ask.notSaved;
  }
}

/**
 * Ask (FR-54–FR-58, FR-60): fixed questions answered on the phone from the
 * engine's numbers, with quick chips. No AI and no network (FR-57).
 */
export function AskScreen({
  onBack,
  onChangePlan,
}: {
  onBack: () => void;
  /** Opens the rule list to change the plan (the Change plan chip). */
  onChangePlan: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const plan = usePlan();
  const ask = useAsk();
  const [text, setText] = useState('');
  const firstGoal =
    plan.goals.find(g => g.savedPaise < g.targetPaise)?.name ??
    s.ask.starters['goal.any'];

  const send = async () => {
    const typed = text;
    setText('');
    await ask.ask(typed);
  };
  const onChip = (c: AskChip) =>
    c.kind === 'change' ? onChangePlan() : ask.chip(c);
  const last = ask.messages[ask.messages.length - 1];
  const offerStarters =
    ask.messages.length === 0 ||
    (last?.from === 'payplan' &&
      (last.answer.kind === 'unknown' ||
        last.answer.kind === 'notYet' ||
        last.answer.kind === 'refuse'));

  return (
    <Screen
      testID="ask"
      title={s.ask.title}
      onBack={onBack}
      footer={
        <View style={styles.inputRow}>
          <TextInput
            testID="ask-input"
            value={text}
            onChangeText={setText}
            placeholder={s.ask.placeholder}
            placeholderTextColor={colors.onSurfaceVariant}
            onSubmitEditing={send}
            returnKeyType="send"
            style={[
              styles.input,
              typography.bodyLarge,
              {
                color: colors.onSurface,
                backgroundColor: colors.surface,
                borderColor: colors.surfaceVariant,
              },
            ]}
          />
          <Button
            testID="ask-send"
            label={s.ask.send}
            onPress={send}
            disabled={ask.loading || ask.busy || text.trim() === ''}
          />
        </View>
      }
    >
      {ask.messages.length === 0 ? (
        <AppText variant="bodyLarge">{s.ask.intro}</AppText>
      ) : null}
      {ask.loading ? (
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.ask.loading}
        </AppText>
      ) : null}
      {ask.messages.map(m => {
        if (m.from === 'user' || m.from === 'user-question') {
          return (
            <View
              key={m.id}
              style={[styles.mine, { backgroundColor: colors.onBackground }]}
            >
              <AppText
                testID={`ask-q-${m.id}`}
                variant="bodyLarge"
                color="background"
              >
                {m.from === 'user'
                  ? m.text
                  : questionText(s, m.question, firstGoal)}
              </AppText>
            </View>
          );
        }
        if (m.from === 'payplan-note') {
          return (
            <Card key={m.id} testID={`ask-note-${m.id}`}>
              <AppText testID="ask-note" variant="bodyLarge">
                {noteText(s, m.note)}
              </AppText>
            </Card>
          );
        }
        const { head, lines } = answerLines(s, m.answer);
        return (
          <Card key={m.id} testID={`ask-a-${m.id}`} style={styles.answer}>
            {m.answer.kind === 'afford' ? (
              <AppText
                testID="ask-verdict"
                variant="labelLarge"
                color={m.answer.verdict === 'ok' ? 'primary' : 'error'}
              >
                {s.ask.verdict[m.answer.verdict]}
              </AppText>
            ) : null}
            <AppText
              testID="ask-head"
              variant="titleMedium"
              color={m.answer.kind === 'failed' ? 'error' : 'onSurface'}
            >
              {head}
            </AppText>
            {lines.map((l, i) => (
              <AppText key={i} testID="ask-line" variant="bodyLarge">
                {l}
              </AppText>
            ))}
            {m.chips.length > 0 ? (
              <View style={styles.chips}>
                {m.chips.map(c => (
                  <Chip
                    key={c.kind}
                    testID={`ask-chip-${c.kind}-${m.id}`}
                    label={s.ask.chips[c.kind]}
                    selected={false}
                    onPress={() => onChip(c)}
                  />
                ))}
              </View>
            ) : null}
          </Card>
        );
      })}
      {offerStarters && !ask.loading ? (
        <View style={styles.chips}>
          {ask.starters.map((q, i) => (
            <Chip
              key={i}
              testID={`ask-starter-${i}`}
              label={questionText(s, q, firstGoal)}
              selected={false}
              onPress={() => ask.askQuestion(q)}
            />
          ))}
        </View>
      ) : null}
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {s.ask.note}
      </AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  input: {
    flex: 1,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  mine: {
    alignSelf: 'flex-end',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: '85%',
  },
  answer: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
