import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintPill,
  MintStatusBanner,
  Screen,
  spacing,
} from '../../../ui';

export interface PricingScreenProps {
  onBrowsePacks: () => void;
  onPlusDetails: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #59 Tools & Plus · Pricing & Plans (M12 preview, 01 · Mint). */
export function PricingScreen({
  onBrowsePacks,
  onPlusDetails,
  onBack,
  onNotifications,
  onMore,
}: PricingScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.pricing;

  return (
    <Screen
      testID="mint-pricing"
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
      <MintStatusBanner status="plus" />

      <Card style={styles.card}>
        <View style={styles.rowHead}>
          <AppText variant="titleMedium">{t.freeTitle}</AppText>
          <MintPill label={t.freePrice} />
        </View>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {t.freeBody}
        </AppText>
        <Button
          testID="pricing-free"
          variant="secondary"
          label={t.continueFree}
          onPress={onBack}
        />
      </Card>

      <Card style={styles.card}>
        <View style={styles.rowHead}>
          <AppText variant="titleMedium">{t.packsTitle}</AppText>
          <MintPill label={t.packsPrice} tone="warn" />
        </View>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {t.packsBody}
        </AppText>
        <Button
          testID="pricing-packs"
          variant="secondary"
          label={t.browsePacks}
          onPress={onBrowsePacks}
        />
      </Card>

      <Card style={styles.card}>
        <View style={styles.rowHead}>
          <AppText variant="titleMedium">{t.plusTitle}</AppText>
          <MintPill label={`${t.plusPrice} · ${t.plusAlt}`} tone="rule" />
        </View>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {t.plusBody}
        </AppText>
        <Button
          testID="pricing-plus"
          label={t.reviewPlus}
          onPress={onPlusDetails}
        />
      </Card>

      <MintCallout tone="warning">{t.callout}</MintCallout>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  rowHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
});
