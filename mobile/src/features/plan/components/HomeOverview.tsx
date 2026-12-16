import React from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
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

export function HomeOverview({ home }: { home: HomeState }) {
  const s = useStrings();
  const colors = useColors();
  const { width, fontScale } = useWindowDimensions();
  const income = formatRupees(
    home.cycle?.actualIncomePaise ?? home.expectedSalary,
  );
  const fixed =
    home.monthlyFixed === null ? '—' : formatRupees(home.monthlyFixed);
  // Keep both amounts readable for large text or long Indian currency groups.
  const stack =
    (width - 100) / 2 < Math.max(income.length, fixed.length) * 12 * fontScale;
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
      </View>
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
  days: {
    alignSelf: 'center',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  bold: { fontWeight: '700' },
});
