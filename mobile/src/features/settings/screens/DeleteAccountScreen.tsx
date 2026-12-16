import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintStatusBanner,
  Screen,
  TextField,
  spacing,
} from '../../../ui';
import { useLocalData } from '../hooks/useLocalData';

export interface DeleteAccountScreenProps {
  onErased: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #74 Account & safety · Erase local phone data (01 · Mint). */
export function DeleteAccountScreen({
  onErased,
  onBack,
  onNotifications,
  onMore,
}: DeleteAccountScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.deleteScreen;
  const data = useLocalData(onErased);
  const [typed, setTyped] = useState('');
  const confirmedText = typed.trim().toUpperCase() === 'DELETE';

  return (
    <Screen
      testID="mint-delete-account"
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
      <MintStatusBanner status="implemented" />

      <MintCallout tone="warning">{t.warning}</MintCallout>

      <Card style={styles.card}>
        <TextField
          testID="delete-confirm-input"
          label={t.typeHint}
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
        />
        {data.failure === 'erase' ? (
          <AppText variant="bodyMedium" color="error">
            {s.common.somethingWrong}
          </AppText>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button
          testID="delete-confirm-btn"
          label={t.confirmBtn}
          disabled={!confirmedText || data.busy}
          busy={data.busy}
          onPress={() => {
            data.eraseNow();
          }}
        />
        <Button
          testID="delete-cancel-btn"
          variant="secondary"
          label={t.cancelBtn}
          onPress={onBack}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  actions: { gap: spacing.sm },
});
