import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useLanguage, useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintStatusBanner,
  Screen,
  TextField,
  paiseToInput,
  parseRupees,
} from '../../../ui';
import { useSettings } from '../hooks/useSettings';

export interface FloorScreenProps {
  onSaved?: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #66 Account & safety · Daily spending floor (01 · Mint). */
export function FloorScreen({
  onSaved,
  onBack,
  onNotifications,
  onMore,
}: FloorScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.floorScreen;
  const language = useLanguage();
  const settings = useSettings(() => {});
  const [input, setInput] = useState(paiseToInput(settings.dailyFloorPaise));
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (settings.loaded && !dirty) {
      setInput(paiseToInput(settings.dailyFloorPaise));
    }
  }, [settings.loaded, settings.dailyFloorPaise, dirty]);

  const parsed = parseRupees(input);
  const valid = parsed !== null && parsed >= 0;

  const save = async () => {
    if (!valid || parsed === null) return;
    await settings.saveDailyFloor(parsed);
    onSaved?.();
    onBack();
  };

  return (
    <Screen
      testID="mint-floor"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={`${t.subtitle} (${language.toUpperCase()})`}
      footer={
        <Button
          testID="floor-save"
          label={t.save}
          disabled={!valid || settings.busy}
          busy={settings.busy}
          onPress={save}
        />
      }
    >
      <MintStatusBanner status="implemented" />

      <Card style={styles.card}>
        <TextField
          testID="floor-input"
          label={t.label}
          value={input}
          onChangeText={v => {
            setDirty(true);
            setInput(v);
          }}
          keyboardType="numeric"
        />
        {settings.failed ? (
          <AppText variant="bodyMedium" color="error">
            {s.common.somethingWrong}
          </AppText>
        ) : null}
      </Card>

      <MintCallout>{t.callout}</MintCallout>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
});
