import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Screen,
  sizes,
  spacing,
  useColors,
} from '../../../ui';
import { useAlertSettings, type Toggle } from '../hooks/useAlertSettings';

export interface AlertsScreenProps {
  onBack: () => void;
  /** Plans the alerts again after a change. */
  onChanged: () => void;
}

/** "10:30 PM" for minutes after midnight. */
export function clock(minutes: number, am: string, pm: string): string {
  const h = Math.floor(minutes / 60);
  const m = String(minutes % 60).padStart(2, '0');
  const twelve = h % 12 === 0 ? 12 : h % 12;
  return `${twelve}:${m} ${h < 12 ? am : pm}`;
}

/** Alerts (FR-44): which alerts to get, and quiet hours. */
export function AlertsScreen({
  onBack,
  onChanged,
}: AlertsScreenProps): React.JSX.Element {
  const s = useStrings();
  const a = useAlertSettings(onChanged);
  const rows: { key: Toggle; title: string; body: string }[] = [
    { key: 'limits', title: s.alerts.limits, body: s.alerts.limitsBody },
    { key: 'salary', title: s.alerts.salary, body: s.alerts.salaryRowBody },
    { key: 'bills', title: s.alerts.bills, body: s.alerts.billsBody },
    { key: 'weekly', title: s.alerts.weekly, body: s.alerts.weeklyRowBody },
  ];
  const time = (m: number) => clock(m, s.alerts.am, s.alerts.pm);

  return (
    <Screen testID="alerts" title={s.alerts.title} onBack={onBack}>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {s.alerts.intro}
      </AppText>
      {a.loaded && !a.allowed ? (
        <View style={styles.blocked}>
          <AppText variant="bodyMedium" color="error">
            {s.alerts.notAllowed}
          </AppText>
          <Button
            testID="alerts-allow"
            label={s.alerts.allow}
            onPress={a.allow}
          />
        </View>
      ) : null}
      {rows.map(r => (
        <SwitchRow
          key={r.key}
          testID={`alert-${r.key}`}
          title={r.title}
          body={r.body}
          value={a.settings[r.key]}
          disabled={!a.loaded}
          onPress={() => a.toggle(r.key)}
        />
      ))}
      <SwitchRow
        testID="alert-quiet"
        title={s.alerts.quiet}
        body={s.alerts.quietBody}
        value={a.settings.quiet}
        disabled={!a.loaded}
        onPress={() => a.toggle('quiet')}
      />
      {a.settings.quiet ? (
        <View style={styles.quiet}>
          <TimeStepper
            testID="quiet-from"
            label={s.alerts.from}
            value={time(a.settings.quietFrom)}
            earlier={s.alerts.earlier}
            later={s.alerts.later}
            onStep={steps => a.shift('quietFrom', steps)}
          />
          <TimeStepper
            testID="quiet-to"
            label={s.alerts.to}
            value={time(a.settings.quietTo)}
            earlier={s.alerts.earlier}
            later={s.alerts.later}
            onStep={steps => a.shift('quietTo', steps)}
          />
        </View>
      ) : null}
      {a.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}

function SwitchRow({
  testID,
  title,
  body,
  value,
  disabled,
  onPress,
}: {
  testID: string;
  title: string;
  body: string;
  value: boolean;
  disabled: boolean;
  onPress: () => void;
}): React.JSX.Element {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, { borderColor: colors.surfaceVariant }]}
    >
      <View style={styles.text}>
        <AppText variant="titleMedium">{title}</AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {body}
        </AppText>
      </View>
      <View
        pointerEvents="none"
        importantForAccessibility="no-hide-descendants"
      >
        <Switch value={value} />
      </View>
    </Pressable>
  );
}

function TimeStepper({
  testID,
  label,
  value,
  earlier,
  later,
  onStep,
}: {
  testID: string;
  label: string;
  value: string;
  earlier: string;
  later: string;
  onStep: (steps: number) => void;
}): React.JSX.Element {
  return (
    <View style={styles.stepper}>
      <AppText variant="bodyLarge" style={styles.text}>
        {label}
      </AppText>
      <Pressable
        testID={`${testID}-earlier`}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${earlier}`}
        onPress={() => onStep(-1)}
        style={styles.step}
      >
        <AppText variant="titleLarge">−</AppText>
      </Pressable>
      <AppText testID={`${testID}-value`} variant="titleMedium">
        {value}
      </AppText>
      <Pressable
        testID={`${testID}-later`}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${later}`}
        onPress={() => onStep(1)}
        style={styles.step}
      >
        <AppText variant="titleLarge">+</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.minTouchTarget,
    paddingVertical: spacing.md,
    marginTop: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: spacing.xs },
  blocked: { gap: spacing.sm, marginTop: spacing.md },
  quiet: { gap: spacing.sm, marginTop: spacing.sm },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  step: {
    minWidth: sizes.minTouchTarget,
    minHeight: sizes.minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
