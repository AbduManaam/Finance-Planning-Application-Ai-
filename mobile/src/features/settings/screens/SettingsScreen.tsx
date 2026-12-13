import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import { useStrings, type Language } from '../../../i18n';
import {
  AppText,
  Button,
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
  type FontChoice,
} from '../../../ui';
import { DEFAULT_DAILY_FLOOR_PAISE, useSettings } from '../hooks/useSettings';

export interface SettingsScreenProps {
  /** Updates the app's strings right away. */
  onLanguage: (language: Language) => void;
  /** Redraws the app in the font right away. */
  onFont?: (font: FontChoice) => void;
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
}

/** Settings: language (FR-4), font, plan inputs, app lock (FR-3), alerts (FR-44) and bank SMS tracking (FR-27). */
export function SettingsScreen({
  onLanguage,
  onFont,
  onBack,
  onIncomes,
  onFixedCosts,
  onGoals,
  onSms,
  onAlerts,
}: SettingsScreenProps): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const settings = useSettings(onLanguage, undefined, onFont);
  const hasPlanInputs = Boolean(onIncomes || onFixedCosts || onGoals);
  const [editingFloor, setEditingFloor] = useState(false);
  const [floorText, setFloorText] = useState('');
  const [floorError, setFloorError] = useState<string | null>(null);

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
});
