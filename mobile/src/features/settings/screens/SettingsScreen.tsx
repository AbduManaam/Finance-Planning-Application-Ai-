import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useStrings, type Language } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  ChoiceRow,
  Dialog,
  FontChoices,
  Screen,
  Sheet,
  TextField,
  asFont,
  formatRupees,
  paiseToInput,
  parseRupees,
  sizes,
  spacing,
  useColors,
  useThemeMode,
  type FontChoice,
  type ThemeMode,
} from '../../../ui';
import { LocalDataActions } from './LocalDataActions';
import { DEFAULT_DAILY_FLOOR_PAISE, useSettings } from '../hooks/useSettings';

export interface SettingsScreenProps {
  /** Updates the app's strings right away. */
  onLanguage: (language: Language) => void;
  /** Redraws the app in the font right away. */
  onFont?: (font: FontChoice) => void;
  /** Switches appearance mode immediately (`system` | `light` | `dark`). */
  onThemeMode?: (mode: ThemeMode) => void;
  onBack: () => void;
  /** Opens Income sources to add, edit or remove them after onboarding. */
  onIncomes?: () => void;
  /** Opens Fixed costs (rent, EMI, bills) to add or edit them after onboarding. */
  onFixedCosts?: () => void;
  /** Opens Goal editing after onboarding. */
  onGoals?: () => void;
  /** Opens Bank SMS tracking (FR-27). */
  onSms?: () => void;
  /** Opens Alerts and quiet hours (FR-44). */
  onAlerts?: () => void;
  /** Opens Mint Daily floor screen (#66). */
  onFloorScreen?: () => void;
  /** Opens Mint Ignored SMS rules screen (#68). */
  onIgnoredRules?: () => void;
  /** Opens Mint Widget preview screen (#69). */
  onWidget?: () => void;
  /** Opens Mint App lock settings screen (#70). */
  onAppLock?: () => void;
  /** Opens Mint Backup status screen (#72). */
  onBackup?: () => void;
  /** Opens Mint Privacy & data controls (#73). */
  onPrivacyData?: () => void;
  /** Opens Mint Erase phone data screen (#74). */
  onDeleteAccount?: () => void;
  /** Opens Mint Support screen (#75). */
  onSupport?: () => void;
  /** Opens DEV-only 75-screen Mint reviewer. */
  onDebugScreens?: () => void;
  onErased?: () => void;
  /** Whether a backend auth session is currently stored. */
  signedIn?: boolean;
  /** Opens Sign in / Create account when signed out (FR-1). */
  onSignIn?: () => void;
  /** Opens My account when signed in (B11.4). */
  onMyAccount?: () => void;
}

/** Settings: language (FR-4), font, plan inputs, app lock (FR-3), alerts (FR-44) and bank SMS tracking (FR-27). */
export function SettingsScreen({
  onLanguage,
  onFont,
  onThemeMode,
  onBack,
  onIncomes,
  onFixedCosts,
  onGoals,
  onSms,
  onAlerts,
  onFloorScreen,
  onIgnoredRules,
  onWidget,
  onAppLock,
  onBackup,
  onPrivacyData,
  onDeleteAccount,
  onSupport,
  onDebugScreens,
  onErased,
  signedIn = false,
  onSignIn,
  onMyAccount,
}: SettingsScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const activeThemeMode = useThemeMode();
  const settings = useSettings(onLanguage, undefined, onFont);
  const hasPlanInputs = Boolean(onIncomes || onFixedCosts || onGoals);
  const [editingFloor, setEditingFloor] = useState(false);
  const [floorText, setFloorText] = useState('');
  const [floorError, setFloorError] = useState<string | null>(null);

  const chooseTheme = (mode: ThemeMode) => {
    settings.setThemeMode(mode);
    onThemeMode?.(mode);
  };

  const openFloor = () => {
    setFloorText(paiseToInput(settings.dailyFloorPaise));
    setFloorError(null);
    setEditingFloor(true);
  };

  const saveFloor = async () => {
    const parsed = parseRupees(floorText);
    if (parsed === null || parsed < 0) {
      setFloorError(s.settings.dailyFloorInvalid);
      return;
    }
    await settings.saveDailyFloor(parsed);
    setEditingFloor(false);
  };

  return (
    <Screen testID="settings" title={s.settings.title} onBack={onBack}>
      {signedIn && onMyAccount ? (
        <NavRow
          testID="settings-my-account"
          title={s.account.myAccountTitle}
          body={s.account.myAccountBody}
          onPress={onMyAccount}
        />
      ) : onSignIn ? (
        <NavRow
          testID="settings-sign-in"
          title={s.account.signInTitle}
          body={s.account.signInBody}
          onPress={onSignIn}
        />
      ) : null}
      <AppText variant="titleMedium" accessibilityRole="header">
        {s.settings.appearance}
      </AppText>
      <View style={styles.chips}>
        {(['system', 'light', 'dark'] as const).map(mode => (
          <Chip
            key={mode}
            testID={`settings-theme-${mode}`}
            label={s.settings.themes[mode]}
            selected={activeThemeMode === mode}
            onPress={() => chooseTheme(mode)}
          />
        ))}
      </View>

      <AppText
        variant="titleMedium"
        accessibilityRole="header"
        style={styles.section}
      >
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
      <ChoiceRow
        testID="settings-lang-hi"
        label={s.language.hiNative}
        detail={s.language.hi}
        selected={settings.language === 'hi'}
        onPress={() => settings.chooseLanguage('hi')}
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

      <AppText
        variant="titleMedium"
        accessibilityRole="header"
        style={styles.section}
      >
        {s.settings.securitySection}
      </AppText>
      {/*
        The row is the one touch target. With no screen lock the switch still
        reacts: a disabled switch ignores the tap and the user cannot tell why.
        When App lock is enabled, Android FLAG_SECURE is enforced automatically.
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
              ? settings.lockEnabled
                ? `${s.settings.appLockBody} ${s.settings.appLockPrivacyNote}`
                : s.settings.appLockBody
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

      {hasPlanInputs ? (
        <>
          <AppText
            variant="titleMedium"
            accessibilityRole="header"
            style={styles.section}
          >
            {s.settings.planSection}
          </AppText>
          {onIncomes ? (
            <NavRow
              testID="open-income"
              title={s.settings.incomes}
              body={s.settings.incomesBody}
              onPress={onIncomes}
            />
          ) : null}
          {onFixedCosts ? (
            <NavRow
              testID="open-fixed-costs"
              title={s.settings.fixedCosts}
              body={s.settings.fixedCostsBody}
              onPress={onFixedCosts}
            />
          ) : null}
          {onGoals ? (
            <NavRow
              testID="open-goals"
              title={s.settings.goals}
              body={s.settings.goalsBody}
              onPress={onGoals}
            />
          ) : null}
          <NavRow
            testID="open-daily-floor"
            title={s.settings.dailyFloor}
            body={s.settings.dailyFloorBody(
              formatRupees(settings.dailyFloorPaise),
            )}
            onPress={openFloor}
          />
        </>
      ) : null}

      {onAlerts ? (
        <NavRow
          testID="open-alerts"
          title={s.alerts.settingsRow}
          body={s.alerts.settingsRowBody}
          onPress={onAlerts}
        />
      ) : null}

      {onSms ? (
        <NavRow
          testID="open-sms-settings"
          title={s.sms.settingsRow}
          body={s.sms.privacy}
          onPress={onSms}
        />
      ) : null}

      {onFloorScreen ? (
        <NavRow
          testID="open-floor-screen"
          title={s.mint.floorScreen.title}
          body={s.mint.floorScreen.subtitle}
          onPress={onFloorScreen}
        />
      ) : null}
      {onIgnoredRules ? (
        <NavRow
          testID="open-ignored-rules"
          title={s.mint.ignoredScreen.title}
          body={s.mint.ignoredScreen.subtitle}
          onPress={onIgnoredRules}
        />
      ) : null}
      {onWidget ? (
        <NavRow
          testID="open-widget-preview"
          title={s.mint.widgetScreen.title}
          body={s.mint.widgetScreen.subtitle}
          onPress={onWidget}
        />
      ) : null}
      {onAppLock ? (
        <NavRow
          testID="open-app-lock-screen"
          title={s.mint.lockScreen.title}
          body={s.mint.lockScreen.subtitle}
          onPress={onAppLock}
        />
      ) : null}
      {onBackup ? (
        <NavRow
          testID="open-backup-screen"
          title={s.mint.backupScreen.title}
          body={s.mint.backupScreen.subtitle}
          onPress={onBackup}
        />
      ) : null}
      {onPrivacyData ? (
        <NavRow
          testID="open-privacy-data"
          title={s.mint.privacyScreen.title}
          body={s.mint.privacyScreen.subtitle}
          onPress={onPrivacyData}
        />
      ) : null}
      {onDeleteAccount ? (
        <NavRow
          testID="open-delete-account"
          title={s.mint.deleteScreen.title}
          body={s.mint.deleteScreen.subtitle}
          onPress={onDeleteAccount}
        />
      ) : null}
      {onSupport ? (
        <NavRow
          testID="open-support"
          title={s.mint.supportScreen.title}
          body={s.mint.supportScreen.subtitle}
          onPress={onSupport}
        />
      ) : null}
      {__DEV__ && onDebugScreens ? (
        <NavRow
          testID="open-debug-screens"
          title={s.mint.debugScreen.title}
          body={s.mint.debugScreen.subtitle}
          onPress={onDebugScreens}
        />
      ) : null}

      {onErased && settings.loaded && !settings.busy ? (
        <LocalDataActions onErased={onErased} />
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

      <Sheet
        visible={editingFloor}
        title={s.settings.dailyFloor}
        subtitle={s.settings.dailyFloorHint}
        onClose={() => setEditingFloor(false)}
        footer={
          <Button
            testID="daily-floor-save"
            label={s.settings.dailyFloorSave}
            busy={settings.busy}
            onPress={saveFloor}
          />
        }
      >
        <TextField
          testID="daily-floor-input"
          label={s.settings.dailyFloorInput}
          prefix={s.common.rupee}
          value={floorText}
          onChangeText={t => {
            setFloorText(t);
            setFloorError(null);
          }}
          keyboardType="decimal-pad"
          error={floorError}
        />
        <Button
          testID="daily-floor-reset"
          variant="text"
          label={s.settings.dailyFloorReset}
          onPress={() => {
            setFloorText(paiseToInput(DEFAULT_DAILY_FLOOR_PAISE));
            setFloorError(null);
          }}
        />
      </Sheet>
    </Screen>
  );
}

function NavRow({
  testID,
  title,
  body,
  onPress,
}: {
  testID: string;
  title: string;
  body: string;
  onPress: () => void;
}): React.JSX.Element {
  const colors = useColors();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.row, { borderColor: colors.surfaceVariant }]}
    >
      <View style={styles.text}>
        <AppText variant="titleMedium">{title}</AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {body}
        </AppText>
      </View>
      <AppText variant="titleMedium" importantForAccessibility="no">
        ›
      </AppText>
    </Pressable>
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
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
