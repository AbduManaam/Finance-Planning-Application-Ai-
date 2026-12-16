import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  Chip,
  MintBottomNav,
  MintHeader,
  MintRow,
  MintSection,
  Screen,
  formatRupees,
  spacing,
} from '../../../ui';
import { useDailyMint } from '../hooks/useDailyMint';
import type { Spend } from '../hooks/useHome';

type Filter = 'all' | 'spend' | 'income' | 'unsorted' | 'ignored';
const FILTERS: Filter[] = ['all', 'spend', 'income', 'unsorted', 'ignored'];

export interface ActivityScreenProps {
  smsPending?: number;
  onAddExpense: () => void;
  onSmsReview: () => void;
  onOpenSpend: (spend: Spend) => void;
  onBack?: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #13 Daily money · Transactions & Activity (01 · Mint). */
export function ActivityScreen({
  smsPending = 0,
  onAddExpense,
  onSmsReview,
  onOpenSpend,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ActivityScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.activity;
  const { home, plan } = useDailyMint();
  const [filter, setFilter] = useState<Filter>('all');

  const shownSpends = filter === 'all' || filter === 'spend' ? home.spends : [];

  return (
    <Screen
      testID="mint-activity"
      header={
        <MintHeader
          title={s.appName}
          onBack={onBack}
          onNotifications={onNotifications}
          onMore={onMore}
        />
      }
      title={t.title}
      subtitle={
        home.cycle ? `${home.cycle.start} – ${home.cycle.end}` : undefined
      }
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="home"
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
      <View style={styles.chips}>
        {FILTERS.map(f => (
          <Chip
            key={f}
            testID={`activity-filter-${f}`}
            label={t.filters[f]}
            selected={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </View>

      <Card style={styles.card}>
        {shownSpends.length === 0 ? (
          <MintRow
            label={t.noneCycle}
            detail={t.noneDetail}
            icon="list"
            divider={smsPending > 0}
          />
        ) : (
          shownSpends.map((sp, i) => (
            <MintRow
              key={sp.id}
              testID={`activity-spend-${sp.id}`}
              label={sp.note ?? sp.category ?? sp.bucketName}
              detail={`${sp.bucketName} · ${sp.spentOn}`}
              amount={formatRupees(sp.amountPaise)}
              icon="wallet"
              onPress={() => onOpenSpend(sp)}
              divider={i < shownSpends.length - 1 || smsPending > 0}
            />
          ))
        )}
        {smsPending > 0 && (filter === 'all' || filter === 'unsorted') ? (
          <MintRow
            testID="activity-sms-row"
            label={t.unsortedTitle}
            detail={t.unsortedDetail(smsPending)}
            pill={String(smsPending)}
            icon="bell"
            onPress={onSmsReview}
            divider={false}
          />
        ) : null}
      </Card>

      {plan.costs.length > 0 && (filter === 'all' || filter === 'income') ? (
        <>
          <MintSection title={t.previousSection} />
          <Card style={styles.card}>
            {plan.costs.map((c, i) => (
              <MintRow
                key={c.id}
                label={c.name}
                detail={s.settings.fixedCosts}
                amount={formatRupees(c.amountPaise)}
                icon="wallet"
                divider={i < plan.costs.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}

      <View style={styles.actions}>
        <Button
          testID="activity-add"
          label={t.addExpense}
          onPress={onAddExpense}
        />
        <Button
          testID="activity-review-sms"
          variant="secondary"
          label={t.reviewSms}
          onPress={onSmsReview}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  card: { paddingVertical: spacing.xs },
  actions: { gap: spacing.sm },
});
