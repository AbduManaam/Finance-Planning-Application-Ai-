import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import { Card, MintCallout, MintHeader, MintRow, Screen } from '../../../ui';

export interface SupportScreenProps {
  onSmsReview: () => void;
  onBackup: () => void;
  onPrivacy: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #75 Account & safety · Help & support (01 · Mint). */
export function SupportScreen({
  onSmsReview,
  onBackup,
  onPrivacy,
  onBack,
  onNotifications,
  onMore,
}: SupportScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.supportScreen;

  return (
    <Screen
      testID="mint-support"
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
        <MintRow label={t.howSafe} detail={t.howSafeSub} icon="wallet" />
        <MintRow label={t.howSms} detail={t.howSmsSub} icon="shield" />
        <MintRow
          testID="support-sms"
          label={t.reportSms}
          detail={t.reportSmsSub}
          icon="list"
          onPress={onSmsReview}
        />
        <MintRow
          testID="support-backup"
          label={t.backupRow}
          detail={t.backupSub}
          icon="lock"
          onPress={onBackup}
        />
        <MintRow
          testID="support-privacy"
          label={s.mint.privacyScreen.title}
          detail={s.mint.privacyScreen.subtitle}
          icon="shield"
          onPress={onPrivacy}
          divider={false}
        />
      </Card>

      <MintCallout>{s.mint.privacyScreen.callout}</MintCallout>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
