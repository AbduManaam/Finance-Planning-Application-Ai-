import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  ChoiceRow,
  MintBottomNav,
  MintHeader,
  Screen,
  spacing,
} from '../../../ui';

export type TimingChoice = 'now' | 'next' | 'future';

export interface ChangeTimingScreenProps {
  onChooseRule: (timing: TimingChoice) => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
  onNavHome?: () => void;
  onNavPlan?: () => void;
  onNavAsk?: () => void;
  onNavGoals?: () => void;
}

/** #32 Plan & rules · When should it start? (01 · Mint). */
export function ChangeTimingScreen({
  onChooseRule,
  onBack,
  onNotifications,
  onMore,
  onNavHome,
  onNavPlan,
  onNavAsk,
  onNavGoals,
}: ChangeTimingScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.changeTiming;
  const [selected, setSelected] = useState<TimingChoice>('now');

  return (
    <Screen
      testID="mint-change-timing"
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
      <View style={styles.list}>
        <ChoiceRow
          testID="timing-now"
          label={t.now}
          detail={t.nowSub}
          selected={selected === 'now'}
          onPress={() => setSelected('now')}
        />
        <ChoiceRow
          testID="timing-next"
          label={t.next}
          detail={t.nextSub}
          selected={selected === 'next'}
          onPress={() => setSelected('next')}
        />
        <ChoiceRow
          testID="timing-future"
          label={t.future}
          detail={t.futureSub}
          selected={selected === 'future'}
          onPress={() => setSelected('future')}
        />
      </View>

      <View style={styles.actions}>
        <Button
          testID="timing-choose-rule"
          label={t.chooseRule}
          onPress={() => onChooseRule(selected)}
        />
        <Button
          testID="timing-back-plan"
          variant="secondary"
          label={t.backPlan}
          onPress={onBack}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  actions: { gap: spacing.sm },
});
