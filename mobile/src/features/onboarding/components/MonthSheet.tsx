import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import { AppText, Button, Chip, Sheet, spacing } from '../../../ui';
import { splitYearMonth, yearMonth } from '../hooks/steps';

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

export interface MonthSheetProps {
  visible: boolean;
  /** YYYYMM; earlier months are disabled. */
  earliest: number;
  value: number | null;
  title?: string;
  clearLabel?: string;
  onPick: (ym: number | null) => void;
  onClose: () => void;
}

/** Year stepper and a 12-month grid for choosing a calendar month. */
export function MonthSheet({
  visible,
  earliest,
  value,
  title,
  clearLabel,
  onPick,
  onClose,
}: MonthSheetProps): React.JSX.Element {
  const s = useStrings();
  const start = splitYearMonth(value ?? earliest);
  const [year, setYear] = useState(start.year);
  const [picked, setPicked] = useState<number | null>(value);
  const minYear = splitYearMonth(earliest).year;

  useEffect(() => {
    if (visible) {
      setYear(splitYearMonth(value ?? earliest).year);
      setPicked(value);
    }
  }, [visible, value, earliest]);

  return (
    <Sheet
      visible={visible}
      title={title ?? s.goal.pickDate}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          <Button
            testID="set-date"
            label={s.goal.setDate}
            disabled={picked === null}
            onPress={() => onPick(picked)}
          />
          <Button
            testID="no-date"
            variant="text"
            label={clearLabel ?? s.goal.noDate}
            onPress={() => onPick(null)}
          />
        </View>
      }
    >
      <View style={styles.years}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${year - 1}`}
          disabled={year <= minYear}
          onPress={() => setYear(y => y - 1)}
          hitSlop={12}
        >
          <AppText
            variant="titleLarge"
            color={year <= minYear ? 'outline' : 'onSurface'}
          >
            ‹
          </AppText>
        </Pressable>
        <AppText variant="titleMedium">{year}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${year + 1}`}
          onPress={() => setYear(y => y + 1)}
          hitSlop={12}
        >
          <AppText variant="titleLarge">›</AppText>
        </Pressable>
      </View>
      <View style={styles.grid}>
        {MONTHS.map(m => {
          const ym = yearMonth(year, m);
          const disabled = ym < earliest;
          return (
            <View key={m} style={[styles.cell, disabled && styles.disabled]}>
              <Chip
                testID={`month-${ym}`}
                label={s.goal.months[m - 1]}
                selected={picked === ym}
                onPress={() => !disabled && setPicked(ym)}
              />
            </View>
          );
        })}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  years: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: spacing.sm },
  cell: { width: '25%', alignItems: 'center' },
  disabled: { opacity: 0.35 },
  footer: { gap: spacing.xs },
});
