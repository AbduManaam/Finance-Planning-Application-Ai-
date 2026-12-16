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

export interface PacksScreenProps {
  onOpenWedding: () => void;
  onComparePlus: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #51 Tools & Plus · Plan Packs catalog (M11 preview, 01 · Mint). */
export function PacksScreen({
  onOpenWedding,
  onComparePlus,
  onBack,
  onNotifications,
  onMore,
}: PacksScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;

  return (
    <Screen
      testID="mint-packs"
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
      <MintStatusBanner status="m11" />

      <MintHero
        eyebrow={t.heroEyebrow}
        amount="₹49–₹99"
        subtitle={t.heroSub}
        pill="M11"
      />

      <Card style={styles.card}>
        <MintRow
          testID="pack-open-wedding"
          label={t.dashboardTitle}
          detail={t.dashboardSub}
          pill="₹99"
          icon="pack"
          onPress={onOpenWedding}
        />
        <MintRow
          label={t.whatIfTitle}
          detail={t.heroHeadline}
          icon="plan"
          onPress={onOpenWedding}
          divider={false}
        />
      </Card>

      <MintCallout>{t.heroSub}</MintCallout>

      <View style={styles.actions}>
        <Button
          testID="packs-compare-plus"
          variant="secondary"
          label={t.comparePlus}
          onPress={onComparePlus}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
