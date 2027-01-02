import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintRow,
  MintSection,
  Screen,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { useDailyMint } from '../hooks/useDailyMint';

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

export interface CalendarScreenProps {
  onBills: () => void;
  onAlerts?: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #19 Daily money · Cash-flow calendar (01 · Mint). */
export function CalendarScreen({
  onBills,
  onAlerts,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: CalendarScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.calendarScreen;
  const c = useColors();
  const { getMonthGrid } = useDailyMint();
  const [offset, setOffset] = useState(0);

  const grid = getMonthGrid(offset);
  const monthLabel = `${s.goal.monthsLong[grid.monthIndex]} ${grid.year}`;
  const cells: (number | null)[] = [
    ...Array.from({ length: grid.mondayFirstOffset }, () => null),
    ...Array.from({ length: grid.daysInMonth }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }

  return (
    <Screen
      testID="mint-calendar"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={monthLabel}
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
      <View style={styles.monthBar}>
        <Button
          testID="cal-prev"
          variant="secondary"
          label={s.calendar.previous}
          onPress={() => setOffset(o => o - 1)}
          style={styles.navBtn}
        />
        <AppText variant="titleMedium" style={styles.monthTitle}>
          {monthLabel}
        </AppText>
        <Button
          testID="cal-next"
          variant="secondary"
          label={s.calendar.next}
          onPress={() => setOffset(o => o + 1)}
          style={styles.navBtn}
        />
      </View>

      <Card style={styles.gridCard}>
        <View style={styles.row7}>
          {WEEKDAYS.map((w, i) => (
            <AppText
              key={`wk-${i}`}
              variant="labelMedium"
              color="onSurfaceVariant"
              style={styles.weekday}
            >
              {w}
            </AppText>
          ))}
        </View>
        <View style={styles.gridWrap}>
          {cells.map((day, idx) => {
            if (day === null) {
              return <View key={`empty-${idx}`} style={styles.cell} />;
            }
            const isToday = day === grid.todayDay;
            const hasEvent = grid.eventDays.has(day);
            return (
              <View
                key={`day-${day}`}
                style={[
                  styles.cell,
                  isToday && {
                    backgroundColor: c.primary,
                    borderRadius: radius.sm,
                  },
                  !isToday &&
                    hasEvent && {
                      backgroundColor: c.primaryContainer,
                      borderRadius: radius.sm,
                    },
                ]}
              >
                <AppText
                  variant="labelLarge"
                  color={isToday ? 'onPrimary' : 'onSurface'}
                >
                  {day}
                </AppText>
                {hasEvent ? (
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: isToday ? c.onPrimary : c.primary },
                    ]}
                  />
                ) : null}
              </View>
            );
          })}
        </View>
        <View style={styles.legend}>
          <View style={styles.legendItem}>
            <View style={[styles.dot, { backgroundColor: c.primary }]} />
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {t.legendPlanned}
            </AppText>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.todayChip, { backgroundColor: c.primary }]} />
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {t.legendToday}
            </AppText>
          </View>
        </View>
      </Card>

      <MintSection
        title={t.thisMonth}
        actionLabel={s.mint.billsScreen.title}
        onAction={onBills}
        actionTestID="calendar-to-bills"
      />

      <Card style={styles.listCard}>
        {grid.events.length === 0 ? (
          <MintRow label={s.calendar.empty} divider={false} />
        ) : (
          grid.events.map((ev, i) => (
            <MintRow
              key={`${ev.kind}-${ev.date}-${ev.name}-${i}`}
              label={ev.name}
              detail={`${ev.date} · ${
                ev.kind === 'payday' ? t.salaryEvent : s.calendar.bill
              }`}
              amount={formatRupees(ev.amountPaise)}
              icon={ev.kind === 'payday' ? 'wallet' : 'calendar'}
              divider={i < grid.events.length - 1}
            />
          ))
        )}
      </Card>

      {grid.events.some(ev => ev.kind === 'bill') ? (
        <AppText
          testID="calendar-due-status-note"
          variant="labelMedium"
          color="onSurfaceVariant"
        >
          {s.calendar.dueStatusNote}
        </AppText>
      ) : null}

      {onAlerts ? (
        <Button
          testID="calendar-alerts"
          variant="secondary"
          label={t.manageReminders}
          onPress={onAlerts}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  monthBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  navBtn: { width: 'auto', minWidth: 44, paddingHorizontal: spacing.md },
  monthTitle: { flex: 1, textAlign: 'center' },
  gridCard: { gap: spacing.sm },
  row7: { flexDirection: 'row' },
  weekday: { width: '14.28%', textAlign: 'center', fontWeight: '600' },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: {
    width: '14.28%',
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  dot: { width: 5, height: 5, borderRadius: 3 },
  todayChip: { width: 10, height: 10, borderRadius: 3 },
  legend: {
    flexDirection: 'row',
    gap: spacing.lg,
    paddingTop: spacing.xs,
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  listCard: { padding: 0, overflow: 'hidden' },
});
