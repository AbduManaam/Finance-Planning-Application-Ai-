import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintHeader,
  MintHero,
  MintProgressBar,
  MintRow,
  MintStatusBanner,
  Screen,
  spacing,
} from '../../../ui';
import { WEDDING_PACK_PREVIEW } from '../hooks/useToolsData';

export interface PackSubScreenProps {
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #53 Tools & Plus · Wedding Pack budget breakdown (M11 preview). */
export function PackBudgetScreen({
  onBack,
  onNotifications,
  onMore,
}: PackSubScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;
  const pack = WEDDING_PACK_PREVIEW;

  return (
    <Screen
      testID="mint-pack-budget"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.budgetTitle}
      subtitle={t.dashboardSub}
    >
      <MintStatusBanner status="m11" />
      <MintHero eyebrow={t.eventBudget} amount={pack.budget} />
      {pack.categories.map(cat => (
        <Card key={cat.id} style={styles.catCard}>
          <MintRow
            label={cat.name}
            detail={`${cat.pct}%`}
            amount={cat.amount}
            divider={false}
          />
          <MintProgressBar percent={cat.pct} />
        </Card>
      ))}
      <Button variant="secondary" label={t.backToPack} onPress={onBack} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  catCard: { gap: spacing.xs },
});
