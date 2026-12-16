import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  Button,
  Card,
  MintHeader,
  MintRow,
  MintStatusBanner,
  Screen,
  spacing,
} from '../../../ui';
import { useSmsSetup } from '../hooks/useSmsSetup';

export interface IgnoredRulesScreenProps {
  onReviewSms?: () => void;
  onBack: () => void;
  onNotifications?: () => void;
  onMore?: () => void;
}

/** #68 Account & safety · Ignored SMS senders/rules (01 · Mint). */
export function IgnoredRulesScreen({
  onReviewSms,
  onBack,
  onNotifications,
  onMore,
}: IgnoredRulesScreenProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.ignoredScreen;
  const setup = useSmsSetup();

  return (
    <Screen
      testID="mint-ignored-rules"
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
      <MintStatusBanner status="implemented" />

      <Card style={styles.card}>
        {setup.rules.length === 0 ? (
          <MintRow label={t.none} icon="shield" divider={false} />
        ) : (
          setup.rules.map((rule, i) => (
            <View key={rule.id} style={styles.ruleRow}>
              <MintRow
                testID={`ignored-rule-${rule.id}`}
                label={rule.match}
                detail={t.remove}
                onPress={() => setup.removeRule(rule.id)}
                icon="shield"
                divider={i < setup.rules.length - 1}
              />
            </View>
          ))
        )}
      </Card>

      {onReviewSms ? (
        <Button
          testID="ignored-review-sms"
          variant="secondary"
          label={t.reviewSms}
          onPress={onReviewSms}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
  ruleRow: { gap: spacing.xs },
});
