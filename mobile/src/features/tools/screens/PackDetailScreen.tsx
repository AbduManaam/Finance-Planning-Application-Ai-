import React from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Card,
  MintGrid2,
  MintHeader,
  MintHero,
  MintMetric,
  MintProgressBar,
  MintRow,
  MintStatusBanner,
  Screen,
  spacing,
} from '../../../ui';
import { WEDDING_PACK_PREVIEW } from '../hooks/useToolsData';

export interface PackDetailScreenProps {
  onBudget: () => void;
  onPayments: () => void;
  onVendors: () => void;
  onContributions: () => void;
  onChecklist: () => void;
  onWhatIf: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #52 Tools & Plus · Wedding Pack dashboard (M11 preview, 01 · Mint). */
export function PackDetailScreen({
  onBudget,
  onPayments,
  onVendors,
  onContributions,
  onChecklist,
  onWhatIf,
  onBack,
  onNotifications,
  onMore,
}: PackDetailScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.packs;
  const pack = WEDDING_PACK_PREVIEW;

  return (
    <Screen
      testID="mint-pack-detail"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.dashboardTitle}
      subtitle={t.dashboardSub}
    >
      <MintStatusBanner status="m11" />

      <MintHero
        eyebrow={t.eventBudget}
        amount={pack.budget}
        subtitle={`${t.paid}: ${pack.paid}`}
        pill="M11"
      />

      <Card style={styles.progressCard}>
        <MintProgressBar percent={30} />
      </Card>

      <MintGrid2>
        <MintMetric label={t.paid} value={pack.paid} />
        <MintMetric label={t.remaining} value={pack.remaining} />
      </MintGrid2>

      <Card style={styles.listCard}>
        <MintRow
          testID="pack-to-budget"
          label={t.budgetTitle}
          icon="chart"
          onPress={onBudget}
        />
        <MintRow
          testID="pack-to-payments"
          label={t.paymentsTitle}
          icon="calendar"
          onPress={onPayments}
        />
        <MintRow
          testID="pack-to-vendors"
          label={t.vendorsTitle}
          icon="list"
          onPress={onVendors}
        />
        <MintRow
          testID="pack-to-contributions"
          label={t.contributionsTitle}
          icon="wallet"
          onPress={onContributions}
        />
        <MintRow
          testID="pack-to-checklist"
          label={t.checklistTitle}
          icon="check"
          onPress={onChecklist}
        />
        <MintRow
          testID="pack-to-whatif"
          label={t.whatIfTitle}
          icon="plan"
          onPress={onWhatIf}
          divider={false}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  progressCard: { gap: spacing.sm },
  listCard: { padding: 0, overflow: 'hidden' },
});
