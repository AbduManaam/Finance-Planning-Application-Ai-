import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Screen,
  sizes,
  spacing,
  useColors,
} from '../../../ui';
import { SmsHistoryCard } from '../components/SmsHistoryCard';
import { useSmsSetup } from '../hooks/useSmsSetup';

/** Settings → Bank SMS tracking: on or off, which accounts, who is ignored (app-spec §5A). */
export function SmsSettingsScreen({
  onTurnOn,
  onReview,
  onBack,
  onOpenPhoneSettings,
}: {
  /** Opens the disclosure; tracking is never turned on without it. */
  onTurnOn: () => void;
  onReview?: () => void;
  onBack: () => void;
  onOpenPhoneSettings: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const setup = useSmsSetup();

  return (
    <Screen testID="sms-settings" title={s.sms.settingsRow} onBack={onBack}>
      <AppText testID="sms-state" variant="bodyLarge">
        {setup.enabled ? s.sms.onBody : s.sms.offBody}
      </AppText>
      {setup.enabled && setup.loaded && !setup.permitted ? (
        <Card style={styles.card}>
          <AppText
            testID="sms-no-permission"
            variant="bodyMedium"
            color="error"
          >
            {s.sms.noPermission}
          </AppText>
          <Button
            variant="secondary"
            label={s.sms.openPhoneSettings}
            onPress={onOpenPhoneSettings}
          />
        </Card>
      ) : null}
      <Button
        testID={setup.enabled ? 'sms-turn-off' : 'sms-turn-on'}
        variant={setup.enabled ? 'secondary' : 'primary'}
        label={setup.enabled ? s.sms.turnOff : s.sms.turnOn}
        busy={setup.busy}
        disabled={!setup.loaded}
        onPress={setup.enabled ? setup.turnOff : onTurnOn}
      />
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {s.sms.privacy}
      </AppText>

      {setup.active ? (
        <SmsHistoryCard onReview={onReview} onImported={setup.reload} />
      ) : null}

      <AppText variant="titleMedium" accessibilityRole="header">
        {s.sms.accountsTitle}
      </AppText>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {setup.accounts.length === 0 ? s.sms.noAccounts : s.sms.accountsHint}
      </AppText>
      {setup.accounts.map(a => (
        <Pressable
          key={a.last4}
          testID={`sms-account-${a.last4}`}
          accessibilityRole="switch"
          accessibilityLabel={s.sms.account(a.last4)}
          accessibilityState={{ checked: a.tracked, busy: setup.busy }}
          disabled={setup.busy}
          onPress={() => setup.setAccountTracked(a.last4, !a.tracked)}
          style={[styles.row, { borderColor: colors.surfaceVariant }]}
        >
          <AppText variant="bodyLarge" style={styles.grow}>
            {s.sms.account(a.last4)}
          </AppText>
          <View
            pointerEvents="none"
            importantForAccessibility="no-hide-descendants"
          >
            <Switch value={a.tracked} />
          </View>
        </Pressable>
      ))}

      <AppText variant="titleMedium" accessibilityRole="header">
        {s.sms.rulesTitle}
      </AppText>
      {setup.rules.length === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.sms.noRules}
        </AppText>
      ) : (
        setup.rules.map(r => (
          <View
            key={r.id}
            style={[styles.row, { borderColor: colors.surfaceVariant }]}
          >
            <AppText variant="bodyLarge" style={styles.grow}>
              {r.match}
            </AppText>
            <Button
              testID={`sms-rule-${r.id}`}
              variant="text"
              label={s.common.remove}
              accessibilityLabel={s.sms.removeRule(r.match)}
              disabled={setup.busy}
              onPress={() => setup.removeRule(r.id)}
              style={styles.removeButton}
            />
          </View>
        ))
      )}
      {setup.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.minTouchTarget,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1 },
  removeButton: { width: 'auto' },
});
