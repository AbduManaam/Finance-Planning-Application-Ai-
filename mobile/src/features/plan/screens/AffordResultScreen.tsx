import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintCompare,
  MintHeader,
  MintHero,
  MintPill,
  MintRow,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import type { Afford } from '../hooks/usePlan';

export interface AffordResultScreenProps {
  pricePaise: number;
  afford: Afford;
  onAskAnother: () => void;
  onBackHome: () => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #42 Goals & assistant · Purchase afford result (01 · Mint). */
export function AffordResultScreen({
  pricePaise,
  afford,
  onAskAnother,
  onBackHome,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: AffordResultScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.affordScreen;

  const tone =
    afford.verdict === 'not_now'
      ? 'danger'
      : afford.verdict === 'tight'
      ? 'warn'
      : 'default';

  return (
    <Screen
      testID="mint-afford-result"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="ask"
            onHome={onNavHome}
            onPlan={onNavPlan}
            onAsk={onNavAsk}
            onGoals={onNavGoals}
            labels={{
              home: s.home.dashboard,
              plan: s.home.planTab,
              ask: s.ask.open,
              goals: s.home.goalsTab,
            }}
          />
        ) : undefined
      }
    >
      <MintHero
        eyebrow={t.price}
        amount={formatRupees(pricePaise)}
        subtitle={s.ask.verdict[afford.verdict]}
      />

      <MintCompare
        subtitle={s.mint.expenseConfirm.dailyLabel}
        before={formatRupees(afford.dailyBefore)}
        after={formatRupees(afford.dailyAfter)}
      />

      <View style={styles.pillRow}>
        <MintPill label={s.home.verdict[afford.verdict]} tone={tone} />
      </View>

      <Card style={styles.card}>
        <MintRow
          label={t.spendRemaining}
          amount={formatRupees(Math.max(0, afford.spendLeftAfter))}
          divider={afford.spendLeftAfter < 0}
        />
        {afford.spendLeftAfter < 0 ? (
          <MintRow
            label={t.shortfall}
            amount={formatRupees(Math.abs(afford.spendLeftAfter))}
            divider={false}
          />
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button
          testID="afford-ask-another"
          label={t.askAnother}
          onPress={onAskAnother}
        />
        <Button
          testID="afford-back-home"
          variant="secondary"
          label={t.backHome}
          onPress={onBackHome}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pillRow: { alignItems: 'flex-start' },
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
