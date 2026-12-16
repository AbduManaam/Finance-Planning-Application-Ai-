import React from 'react';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintCallout,
  MintHeader,
  MintStatusBanner,
  Screen,
} from '../../../ui';

export interface SplitBillsScreenProps {
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #49 Tools & Plus · Split bills (deferred / dropped per SRS v2.3). */
export function SplitBillsScreen({
  onBack,
  onNotifications,
  onMore,
}: SplitBillsScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.splitBillsScreen;

  return (
    <Screen
      testID="mint-split-bills"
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
      <MintStatusBanner status="dropped" />
      <Card>
        <MintCallout tone="warning">{t.body}</MintCallout>
      </Card>
      <Button
        testID="split-bills-back"
        variant="secondary"
        label={t.backTools}
        onPress={onBack}
      />
    </Screen>
  );
}
