import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintHeader,
  MintRow,
  MintStatusBanner,
  Screen,
} from '../../../ui';
import { WEDDING_PACK_PREVIEW } from '../hooks/useToolsData';
import type { PackSubScreenProps } from './PackBudgetScreen';

/** #54 Tools & Plus · Wedding Pack payment timeline (M11 preview). */
export function PackPaymentsScreen({
  onBack,
  onNotifications,
  onMore,
}: PackSubScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;
  const items = WEDDING_PACK_PREVIEW.payments;

  return (
    <Screen
      testID="mint-pack-payments"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.paymentsTitle}
      subtitle={t.dashboardSub}
    >
      <MintStatusBanner status="m11" />
      <Card style={styles.card}>
        {items.map((p, i) => (
          <MintRow
            key={p.id}
            label={p.title}
            detail={p.date}
            amount={p.amount}
            pill={p.status}
            pillTone={p.status === 'Paid' ? 'default' : 'warn'}
            icon="calendar"
            divider={i < items.length - 1}
          />
        ))}
      </Card>
      <Button variant="secondary" label={t.backToPack} onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
