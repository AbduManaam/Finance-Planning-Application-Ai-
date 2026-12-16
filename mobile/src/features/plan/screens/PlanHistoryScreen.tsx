import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintBottomNav,
  MintHeader,
  MintRow,
  Screen,
  spacing,
} from '../../../ui';
import { ruleName } from '../components/text';
import { usePlan, versionRule } from '../hooks/usePlan';

export interface PlanHistoryScreenProps {
  onChangePlan: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #34 Plan & rules · Plan history (01 · Mint). */
export function PlanHistoryScreen({
  onChangePlan,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: PlanHistoryScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.historyScreen;
  const plan = usePlan();
  const versions = [...plan.history].reverse();

  return (
    <Screen
      testID="mint-plan-history"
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
      flushFooter
      footer={
        onNavHome ? (
          <MintBottomNav
            active="plan"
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
      <Card style={styles.card}>
        {versions.length === 0 ? (
          <MintRow label={t.none} icon="plan" divider={false} />
        ) : (
          versions.map((v, i) => {
            const rule = versionRule(v);
            const name = rule ? ruleName(s, rule) : v.rule;
            const isCurrent = plan.current?.id === v.id;
            const isScheduled = plan.scheduled?.id === v.id;
            const pill = isScheduled
              ? t.scheduled
              : isCurrent
              ? t.current
              : undefined;
            return (
              <MintRow
                key={v.id}
                testID={`history-row-${v.id}`}
                label={name}
                detail={`${v.effectiveFrom} · ${s.change.reasons[v.reason]}`}
                pill={pill}
                pillTone={isScheduled ? 'warn' : 'default'}
                icon="plan"
                divider={i < versions.length - 1}
              />
            );
          })
        )}
      </Card>

      <View style={styles.actions}>
        {plan.scheduled ? (
          <Button
            testID="history-cancel-scheduled"
            variant="secondary"
            label={t.cancelScheduled}
            onPress={() => plan.cancelScheduled()}
          />
        ) : null}
        <Button
          testID="history-change-plan"
          label={t.changePlan}
          onPress={onChangePlan}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  actions: { gap: spacing.sm },
});
