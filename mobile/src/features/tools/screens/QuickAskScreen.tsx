import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintStatusBanner,
  MintToggle,
  Screen,
} from '../../../ui';

export interface QuickAskScreenProps {
  onOpenAsk: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #63 Tools & Plus · Quick Ask floating bubble (V2 planned, 01 · Mint). */
export function QuickAskScreen({
  onOpenAsk,
  onBack,
  onNotifications,
  onMore,
}: QuickAskScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.quickAsk;
  const [previewToggle, setPreviewToggle] = useState(false);

  return (
    <Screen
      testID="mint-quick-ask"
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
      <MintStatusBanner status="v2" />

      <Card style={styles.card}>
        <MintToggle
          testID="quick-ask-toggle"
          label={t.toggleTitle}
          detail={t.toggleDetail}
          value={previewToggle}
          disabled
          onValueChange={setPreviewToggle}
          divider={false}
        />
      </Card>

      <MintCallout tone="warning">{t.callout}</MintCallout>

      <Button testID="quick-ask-open" label={t.openAsk} onPress={onOpenAsk} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
