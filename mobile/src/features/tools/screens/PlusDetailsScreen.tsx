import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintHero,
  MintRow,
  MintStatusBanner,
  Screen,
  spacing,
} from '../../../ui';

export interface PlusDetailsScreenProps {
  onBrowsePacks: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #60 Tools & Plus · PayPlan Plus details (M12 preview, 01 · Mint). */
export function PlusDetailsScreen({
  onBrowsePacks,
  onBack,
  onNotifications,
  onMore,
}: PlusDetailsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.pricing;

  return (
    <Screen
      testID="mint-plus-details"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.plusDetailsTitle}
      subtitle={t.plusDetailsSub}
    >
      <MintStatusBanner status="plus" />

      <MintHero
        eyebrow={t.plusTitle}
        amount={t.plusPrice}
        subtitle={t.plusAlt}
      />

      <Card style={styles.listCard}>
        <MintRow label={s.mint.moreTools.insights} icon="chart" />
        <MintRow label={s.mint.moreTools.forecast} icon="chart" />
        <MintRow label={s.mint.moreTools.subscriptions} icon="calendar" />
        <MintRow label={s.mint.moreTools.receipts} icon="list" />
        <MintRow label={s.mint.moreTools.scanPay} icon="qr" divider={false} />
      </Card>

      <MintCallout tone="warning">{t.callout}</MintCallout>

      <View style={styles.actions}>
        <Button
          testID="plus-browse-packs"
          variant="secondary"
          label={t.browsePacks}
          onPress={onBrowsePacks}
        />
        <Button
          testID="plus-continue-trial"
          label={t.continueFree}
          onPress={onBack}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  listCard: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
