import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import type { HomeState } from '../hooks/useHome';

function SummaryAmount({
  label,
  value,
  testID,
}: {
  label: string;
  value: string;
  testID: string;
}) {
  return (
    <Card style={styles.summary}>
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {label}
      </AppText>
      <AppText
        variant="titleLarge"
        testID={testID}
        style={styles.amount}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </AppText>
    </Card>
  );
}

export function HomeOverview({
  home,
  onUpdateAvailableMoney,
  onMarkBillPaid,
}: {
  home: HomeState;
  onUpdateAvailableMoney?: () => void;
  onMarkBillPaid?: (billItemId: number) => void;
}) {
  const s = useStrings();
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const av = s.home.availableMoney;
  const income = formatRupees(
    home.cycle?.actualIncomePaise ?? home.expectedSalary,
  );
  const fixed =
    home.monthlyFixed === null ? '—' : formatRupees(home.monthlyFixed);
  // Keep both amounts readable for large text or long Indian currency groups.
  const stack =
    (width - 100) / 2 < Math.max(income.length, fixed.length) * 12 * fontScale;
  const isFunded = home.accounting?.mode === 'funded' && home.snapshot !== null;
  const unpaidItems =
    home.snapshot?.billItems.filter(b => b.status === 'unpaid_included') ?? [];
  return (
    <View style={styles.overview}>
      <View style={stack ? styles.overview : styles.totals}>
        <SummaryAmount
          label={s.settings.incomes}
          value={income}
          testID="home-income"
        />
        <SummaryAmount
          label={s.settings.fixedCosts}
          value={fixed}
          testID="home-fixed-costs"
        />
      </View>
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <View
          pointerEvents="none"
          style={[styles.ring, { borderColor: colors.onPrimary }]}
        />
        <AppText variant="labelMedium" color="onPrimary" style={styles.eyebrow}>
          {s.home.safeToday}
        </AppText>
        <AppText
          testID="home-daily"
          variant="displaySmall"
          color="onPrimary"
          style={styles.daily}
          numberOfLines={1}
          adjustsFontSizeToFit
        >
          {formatRupees(home.daily)}
        </AppText>
        <View style={styles.bottom}>
          <AppText
            testID="home-left"
            variant="labelMedium"
            color="onPrimary"
            style={styles.left}
          >
            {s.home.spendLeft(
              formatRupees(home.spendLeft),
              formatRupees(home.spendMonth),
            )}
          </AppText>
          <View
            style={[
              styles.days,
              {
                backgroundColor: colors.onPrimary + '26',
                borderColor: colors.onPrimary + '38',
              },
            ]}
          >
            <AppText
              variant="labelMedium"
              color="onPrimary"
              style={styles.bold}
            >
              {s.home.daysLeft(home.daysLeft)}
            </AppText>
          </View>
        </View>
        <AppText
          testID="home-mode-label"
          variant="labelMedium"
          color="onPrimary"
          style={styles.modeNote}
        >
          {isFunded && home.snapshot
            ? av.provenance(
                formatRupees(home.snapshot.reportedBalancePaise),
                av.scopes[home.snapshot.scope],
                home.snapshot.asOfDate,
              )
            : s.home.estimatedLabel}
        </AppText>
        {isFunded && home.accounting ? (
          <AppText
            testID="home-binding-note"
            variant="bodyMedium"
            color="onPrimary"
            style={styles.modeNote}
          >
            {home.accounting.binding === 'funded'
              ? av.cappedByFunded(formatRupees(home.accounting.fundedCapacity))
              : av.cappedByBudget(formatRupees(home.accounting.budgetLeft))}
          </AppText>
        ) : null}
        {home.accounting && home.accounting.extraCashCushion > 0 ? (
          <AppText
            testID="home-cushion-note"
            variant="bodyMedium"
            color="onPrimary"
            style={styles.modeNote}
          >
            {av.extraCushion(formatRupees(home.accounting.extraCashCushion))}
          </AppText>
        ) : null}
      </View>
      {home.accounting && home.accounting.overspentBy > 0 ? (
        <Card testID="home-overspent-banner" style={styles.banner}>
          <AppText variant="bodyMedium" color="error">
            {s.home.overspentBanner(formatRupees(home.accounting.overspentBy))}
          </AppText>
        </Card>
      ) : null}
      {home.freshness?.isStale ? (
        <Card testID="home-stale-banner" style={styles.banner}>
          {home.freshness.waitingIncome ? (
            <AppText variant="bodyMedium" color="warning">
              {av.unreceivedWarning}
            </AppText>
          ) : null}
          {home.freshness.isStaleByAge ? (
            <AppText variant="bodyMedium" color="warning">
              {av.staleAge(home.freshness.ageDays)}
            </AppText>
          ) : null}
          {home.freshness.pendingSmsCount > 0 ? (
            <AppText variant="bodyMedium" color="warning">
              {av.staleSms(home.freshness.pendingSmsCount)}
            </AppText>
          ) : null}
        </Card>
      ) : null}
      {unpaidItems.length > 0 && home.snapshot ? (
        <Card testID="home-unpaid-bills" style={styles.banner}>
          <AppText variant="labelLarge">
            {av.unpaidBillsTitle(
              unpaidItems.length,
              formatRupees(home.snapshot.unpaidBillsIncludedPaise),
            )}
          </AppText>
          {unpaidItems.map(item => (
            <View key={item.id} style={styles.billRow}>
              <AppText variant="bodyMedium" style={styles.billName}>
                {`${item.nameSnapshot} · ${formatRupees(item.dueAmountPaise)}`}
              </AppText>
              {onMarkBillPaid ? (
                <Button
                  testID={`home-mark-bill-paid-${item.id}`}
                  variant="text"
                  label={av.markBillPaid}
                  onPress={() => onMarkBillPaid(item.id)}
                />
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
      {onUpdateAvailableMoney ? (
        <Button
          testID="update-available-money"
          variant="secondary"
          label={av.cta}
          onPress={onUpdateAvailableMoney}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  overview: { gap: 10 },
  totals: { flexDirection: 'row', gap: 10 },
  summary: {
    flexGrow: 1,
    flexBasis: 'auto',
    width: '100%',
    flexShrink: 1,
    gap: spacing.xs,
    padding: 14,
    justifyContent: 'space-between',
  },
  amount: { fontSize: 21, letterSpacing: -0.6, fontWeight: '700' },
  hero: {
    padding: 19,
    borderRadius: radius.lg,
    overflow: 'hidden',
    gap: spacing.sm,
  },
  ring: {
    position: 'absolute',
    right: -55,
    top: -61,
    width: 190,
    height: 190,
    borderRadius: 95,
    borderWidth: 20,
    opacity: 0.11,
  },
  eyebrow: { textTransform: 'uppercase', letterSpacing: 0.35, opacity: 0.94 },
  daily: {
    fontWeight: '700',
    fontSize: 44,
    lineHeight: 54,
    letterSpacing: -1.2,
  },
  bottom: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sm,
    justifyContent: 'space-between',
  },
  left: { flexGrow: 1, flexBasis: 160, flexShrink: 1 },
  modeNote: { opacity: 0.92 },
  banner: { gap: spacing.xs },
  billRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  billName: { flex: 1 },
  days: {
    alignSelf: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  bold: { fontWeight: '700' },
});
