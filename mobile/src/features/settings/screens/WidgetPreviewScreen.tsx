import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintHero,
  MintStatusBanner,
  Screen,
  formatRupees,
} from '../../../ui';
import { useWidgetPreview } from '../hooks/useWidgetPreview';

export interface WidgetPreviewScreenProps {
  dailyPaise: number;
  spendLeftPaise: number;
  daysLeft: number;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #69 Account & safety · Home-screen Daily Widget preview (01 · Mint). */
export function WidgetPreviewScreen({
  dailyPaise,
  spendLeftPaise,
  daysLeft,
  onBack,
  onNotifications,
  onMore,
}: WidgetPreviewScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.widgetScreen;
  const widget = useWidgetPreview({ dailyPaise, spendLeftPaise, daysLeft });

  const sub = `${formatRupees(spendLeftPaise)} · ${daysLeft}d`;

  return (
    <Screen
      testID="mint-widget"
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

      <MintHero
        eyebrow={t.heroEyebrow}
        amount={formatRupees(dailyPaise)}
        subtitle={sub}
      />

      <MintCallout>{t.callout}</MintCallout>

      {widget.refreshed ? (
        <Card style={styles.card}>
          <AppText
            testID="widget-refreshed"
            variant="bodyMedium"
            color="primary"
          >
            {t.refreshed}
          </AppText>
        </Card>
      ) : null}

      <Button
        testID="widget-refresh"
        label={t.refresh}
        onPress={() => widget.refresh(t.heroEyebrow, sub)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
});
