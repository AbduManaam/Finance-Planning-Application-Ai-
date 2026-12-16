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

/** #58 Tools & Plus · Wedding Pack what-if scenarios (M11 preview). */
export function PackWhatIfScreen({
  onBack,
  onNotifications,
  onMore,
}: PackSubScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;
  const items = WEDDING_PACK_PREVIEW.whatIfOptions;

  return (
    <Screen
      testID="mint-pack-whatif"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.whatIfTitle}
      subtitle={t.dashboardSub}
    >
      <MintStatusBanner status="m11" />
      <Card style={styles.card}>
        {items.map((item, i) => (
          <MintRow
            key={item.id}
            label={item.label}
            detail={item.detail}
            amount={item.budget}
            icon="plan"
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
