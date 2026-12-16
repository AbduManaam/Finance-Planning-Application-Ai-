import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Card,
  MintCallout,
  MintHeader,
  MintRow,
  MintStatusBanner,
  Screen,
} from '../../../ui';

export interface PrivacyDataScreenProps {
  onExport?: () => void;
  onDelete: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #73 Account & safety · Privacy & data controls (01 · Mint). */
export function PrivacyDataScreen({
  onExport,
  onDelete,
  onBack,
  onNotifications,
  onMore,
}: PrivacyDataScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.privacyScreen;

  return (
    <Screen
      testID="mint-privacy-data"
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

      <Card style={styles.card}>
        <MintRow label={t.localLabel} detail={t.localDetail} icon="shield" />
        {onExport ? (
          <MintRow
            testID="privacy-export"
            label={t.exportLabel}
            detail={t.exportDetail}
            icon="down"
            onPress={onExport}
          />
        ) : null}
        <MintRow
          testID="privacy-delete"
          label={t.deleteLabel}
          detail={t.deleteDetail}
          icon="lock"
          onPress={onDelete}
          divider={false}
        />
      </Card>

      <MintCallout>{t.callout}</MintCallout>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
