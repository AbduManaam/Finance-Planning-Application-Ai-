import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintRow,
  MintStatusBanner,
  Screen,
} from '../../../ui';
import { useToolsSnapshot } from '../hooks/useToolsData';

export interface BackupScreenProps {
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #72 Account & safety · Encrypted cloud backup (M10 planned, 01 · Mint). */
export function BackupScreen({
  onBack,
  onNotifications,
  onMore,
}: BackupScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.backupScreen;
  const tools = useToolsSnapshot();

  return (
    <Screen
      testID="mint-backup"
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
      <MintStatusBanner status="m10" />

      <Card style={styles.card}>
        <MintRow
          label={t.cloudLabel}
          detail={t.cloudStatus}
          pill={t.offPill}
          pillTone="warn"
          icon="shield"
        />
        <MintRow
          label={s.mint.reports.csvTitle}
          icon="down"
          onPress={() => tools.exportFile(s.localData.export, 'csv')}
          divider={false}
        />
      </Card>

      <MintCallout>{t.callout}</MintCallout>

      <Button
        testID="backup-local-export"
        variant="secondary"
        label={s.mint.reports.csvTitle}
        onPress={() => tools.exportFile(s.localData.export, 'csv')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
