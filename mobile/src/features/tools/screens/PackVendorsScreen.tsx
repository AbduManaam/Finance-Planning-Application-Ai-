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

/** #55 Tools & Plus · Wedding Pack vendors (M11 preview). */
export function PackVendorsScreen({
  onBack,
  onNotifications,
  onMore,
}: PackSubScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;
  const items = WEDDING_PACK_PREVIEW.vendors;

  return (
    <Screen
      testID="mint-pack-vendors"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.vendorsTitle}
      subtitle={t.dashboardSub}
    >
      <MintStatusBanner status="m11" />
      <Card style={styles.card}>
        {items.map((v, i) => (
          <MintRow
            key={v.id}
            label={v.name}
            detail={`${v.role} · ${t.paid}: ${v.paid}`}
            amount={v.due}
            icon="list"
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
