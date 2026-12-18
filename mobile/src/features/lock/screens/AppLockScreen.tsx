import React, { useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintToggle,
  Screen,
  spacing,
} from '../../../ui';
import { useAppLock } from '../hooks/useAppLock';

export interface AppLockScreenProps {
  lockEnabled: boolean;
  onLockChanged?: (enabled: boolean) => void;
  onPreviewLockScreen?: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #70 Account & safety · App lock settings (01 · Mint). */
export function AppLockScreen({
  lockEnabled,
  onLockChanged,
  onPreviewLockScreen,
  onBack,
  onNotifications,
  onMore,
}: AppLockScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.lockScreen;
  const appLock = useAppLock(lockEnabled);
  const [enabled, setEnabled] = useState(lockEnabled);
  const [hideInRecents, setHideInRecents] = useState(() =>
    appLock.privacyScreenEnabled(),
  );
  const [busy, setBusy] = useState(false);

  const toggle = async (next: boolean) => {
    setBusy(true);
    try {
      if (next) {
        const res = await appLock.enable(s.lock.promptTitle);
        if (res === 'enabled') {
          setEnabled(true);
          onLockChanged?.(true);
        }
      } else {
        await appLock.disable();
        setEnabled(false);
        onLockChanged?.(false);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      testID="mint-app-lock"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={t.subtitle}
    >
      <Card style={styles.card}>
        <MintToggle
          testID="app-lock-toggle"
          label={t.toggleLabel}
          detail={t.toggleDetail}
          value={enabled}
          disabled={busy}
          onValueChange={toggle}
        />
        <MintToggle
          testID="app-lock-hide-recents"
          label={s.settings.hideInRecents}
          detail={s.settings.hideInRecentsBody}
          value={hideInRecents}
          onValueChange={next => {
            setHideInRecents(next);
            appLock.setPrivacyScreen(next);
          }}
          divider={false}
        />
      </Card>

      <MintCallout>{t.callout}</MintCallout>

      <View style={styles.actions}>
        <Button
          testID="app-lock-security-settings"
          variant="secondary"
          label={t.openDeviceSettings}
          onPress={() =>
            Linking.sendIntent('android.settings.SECURITY_SETTINGS').catch(() =>
              Linking.openSettings(),
            )
          }
        />
        {onPreviewLockScreen ? (
          <Button
            testID="app-lock-preview"
            variant="secondary"
            label={t.previewLocked}
            onPress={onPreviewLockScreen}
          />
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
