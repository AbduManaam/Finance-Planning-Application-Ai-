import React from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useStrings, type Language } from '../../../i18n';
import {
  AppText,
  ChoiceRow,
  Dialog,
  FontChoices,
  Screen,
  asFont,
  sizes,
  spacing,
  useColors,
  type FontChoice,
} from '../../../ui';
import { useSettings } from '../hooks/useSettings';

export interface SettingsScreenProps {
  /** Updates the app's strings right away. */
  onLanguage: (language: Language) => void;
  /** Redraws the app in the font right away. */
  onFont?: (font: FontChoice) => void;
  onBack: () => void;
  /** Opens Bank SMS tracking (FR-27). */
  onSms?: () => void;
  /** Opens Alerts and quiet hours (FR-44). */
  onAlerts?: () => void;
}

/** Settings: language (FR-4), the app lock (FR-3), alerts (FR-44) and bank SMS tracking (FR-27). */
export function SettingsScreen({
  onLanguage,
  onFont,
  onBack,
  onSms,
  onAlerts,
}: SettingsScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const settings = useSettings(onLanguage, undefined, onFont);

  return (
    <Screen testID="settings" title={s.settings.title} onBack={onBack}>
      <AppText variant="titleMedium" accessibilityRole="header">
        {s.settings.language}
      </AppText>
      <ChoiceRow
        testID="settings-lang-en"
        label={s.language.enNative}
        detail={s.language.en}
        selected={settings.language === 'en'}
        onPress={() => settings.chooseLanguage('en')}
      />
      <ChoiceRow
        testID="settings-lang-ml"
        label={s.language.mlNative}
        detail={s.language.ml}
        selected={settings.language === 'ml'}
        onPress={() => settings.chooseLanguage('ml')}
      />

      <AppText
        variant="titleMedium"
        accessibilityRole="header"
        style={styles.section}
      >
        {s.settings.font}
      </AppText>
      <FontChoices
        testID="settings-font"
        value={asFont(settings.font)}
        names={s.font.names}
        details={s.font.details}
        onChoose={settings.chooseFont}
      />

      {/*
        The row is the one touch target. With no screen lock the switch still
        reacts: a disabled switch ignores the tap and the user cannot tell why.
      */}
      <Pressable
        testID="app-lock"
        accessibilityRole="switch"
        accessibilityLabel={s.settings.appLock}
        accessibilityState={{
          checked: settings.lockEnabled,
          busy: settings.busy,
        }}
        disabled={!settings.loaded || settings.busy}
        onPress={() =>
          settings.setLock(!settings.lockEnabled, s.settings.confirmTitle)
        }
        style={[styles.row, { borderColor: colors.surfaceVariant }]}
      >
        <View style={styles.text}>
          <AppText variant="titleMedium">{s.settings.appLock}</AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {settings.lockAvailable
              ? s.settings.appLockBody
              : s.settings.noScreenLock}
          </AppText>
        </View>
        <View
          pointerEvents="none"
          importantForAccessibility="no-hide-descendants"
        >
          <Switch value={settings.lockEnabled} />
        </View>
      </Pressable>

      {onAlerts ? (
        <Pressable
          testID="open-alerts"
          accessibilityRole="button"
          onPress={onAlerts}
          style={[styles.row, { borderColor: colors.surfaceVariant }]}
        >
          <View style={styles.text}>
            <AppText variant="titleMedium">{s.alerts.settingsRow}</AppText>
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {s.alerts.settingsRowBody}
            </AppText>
          </View>
          <AppText variant="titleMedium" importantForAccessibility="no">
            ›
          </AppText>
        </Pressable>
      ) : null}

      {onSms ? (
        <Pressable
          testID="open-sms-settings"
          accessibilityRole="button"
          onPress={onSms}
          style={[styles.row, { borderColor: colors.surfaceVariant }]}
        >
          <View style={styles.text}>
            <AppText variant="titleMedium">{s.sms.settingsRow}</AppText>
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {s.sms.privacy}
            </AppText>
          </View>
          <AppText variant="titleMedium" importantForAccessibility="no">
            ›
          </AppText>
        </Pressable>
      ) : null}

      {settings.failed ? (
        <AppText variant="bodyMedium" color="error">
          {s.common.somethingWrong}
        </AppText>
      ) : null}

      <Dialog
        visible={settings.explaining}
        title={s.settings.noScreenLock}
        body={s.settings.needsScreenLockBody}
        confirmLabel={s.settings.openSecuritySettings}
        cancelLabel={s.settings.notNow}
        onConfirm={settings.openSecuritySettings}
        onCancel={settings.closeExplain}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: sizes.minTouchTarget,
    paddingVertical: spacing.md,
    marginTop: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, gap: spacing.xs },
  section: { marginTop: spacing.lg },
});
