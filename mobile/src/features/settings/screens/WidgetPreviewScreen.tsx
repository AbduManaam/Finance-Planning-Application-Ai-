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
  Screen,
  formatRupees,
} from '../../../ui';
import { useWidgetPreview } from '../hooks/useWidgetPreview';

export interface WidgetPreviewScreenProps {
  dailyPaise: number;
  spendLeftPaise: number;
  daysLeft: number;
  locked?: boolean;
  ready?: boolean;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #69 Account & safety · Home-screen Daily Widget preview (01 · Mint). */
export function WidgetPreviewScreen({
  dailyPaise,
  spendLeftPaise,
  daysLeft,
  locked = false,
  ready = true,
  onBack,
  onNotifications,
  onMore,
}: WidgetPreviewScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.widgetScreen;
  const widget = useWidgetPreview({
    dailyPaise,
    spendLeftPaise,
    daysLeft,
    locked,
    ready,
  });
  const canShow = !locked && ready;

  const amountText = canShow ? formatRupees(dailyPaise) : '—';
  const sub = canShow
    ? `${formatRupees(spendLeftPaise)} · ${daysLeft}d`
    : locked
    ? t.lockedHidden
    : t.unavailableHidden;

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
      <MintHero eyebrow={t.heroEyebrow} amount={amountText} subtitle={sub} />

      <MintCallout>{t.callout}</MintCallout>

      {widget.refreshed && canShow ? (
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
        disabled={!canShow}
        onPress={() => widget.refresh(t.heroEyebrow, sub)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
});
