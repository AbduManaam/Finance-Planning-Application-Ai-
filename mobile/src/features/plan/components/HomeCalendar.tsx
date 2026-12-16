import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { buildCalendarEvents } from '../../../domain/calendar';
import { isoDay, monthAfter, payDateOfMonth } from '../../../domain/cycle';
import { computeHomeStreak } from '../../../domain/streak';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Sheet,
  formatRupees,
  spacing,
} from '../../../ui';
import type { HomeState } from '../hooks/useHome';
import { usePlan } from '../hooks/usePlan';

export function HomeCalendar({ home }: { home: HomeState }) {
  const { today, incomes, costs } = usePlan();
  const s = useStrings();
  const t = s.calendar;
  const [offset, setOffset] = useState<number | null>(null);
  const day = isoDay(today);
  const { loggingDays } = computeHomeStreak({
    todayIso: day,
    cycleStart: home.cycle?.start ?? null,
    withinBudget: home.spent <= home.spendMonth,
    spends: home.spends,
  });
  const from = monthAfter(day, offset ?? 0) + '-01';
  const events =
    offset === null
      ? []
      : buildCalendarEvents({
          from,
          to: payDateOfMonth(from, 31),
          incomes,
          fixedCosts: costs,
        });
  const month = s.goal.monthsLong[Number(from.slice(5, 7)) - 1];
  return (
    <Card style={styles.card}>
      <AppText testID="logging-streak" variant="titleMedium">
        {t.streak(loggingDays)}
      </AppText>
      <Button
        testID="open-calendar"
        label={t.title}
        variant="secondary"
        onPress={() => setOffset(0)}
      />
      {offset !== null ? (
        <Sheet
          visible
          title={t.title}
          onClose={() => setOffset(null)}
          footer={
            <Button label={s.common.close} onPress={() => setOffset(null)} />
          }
        >
          <AppText variant="titleLarge" testID="calendar-month">
            {month} {from.slice(0, 4)}
          </AppText>
          <View style={styles.actions}>
            <Button
              testID="calendar-prev"
              variant="secondary"
              label={t.previous}
              onPress={() => setOffset(offset - 1)}
            />
            <Button
              testID="calendar-next"
              variant="secondary"
              label={t.next}
              onPress={() => setOffset(offset + 1)}
            />
          </View>
          {events.length === 0 ? (
            <AppText variant="bodyMedium">{t.empty}</AppText>
          ) : null}
          {events.map(event => (
            <View
              key={
                event.kind +
                '-' +
                (event.kind === 'bill' ? event.costId : event.incomeId)
              }
            >
              <AppText
                variant="labelMedium"
                color={event.date === day ? 'primary' : 'onSurfaceVariant'}
              >
                {Number(event.date.slice(-2))} {month} ·{' '}
                {event.kind === 'payday' ? t.payday : t.bill}
              </AppText>
              <AppText variant="bodyLarge">
                {event.name} · {formatRupees(event.amountPaise)}
              </AppText>
            </View>
          ))}
        </Sheet>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
