import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  BucketDot,
  Button,
  Card,
  Screen,
  formatRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { PlanProblem } from '../components/PlanProblem';
import { bucketName, ruleName, ruleText } from '../components/text';
import { percentOf, usePlan, type RuleOption } from '../hooks/usePlan';

export interface RuleListScreenProps {
  onOpen: (key: string) => void;
  onCustom: () => void;
  onZero: () => void;
  onBack?: () => void;
  onEditIncome?: () => void;
  onEditFixedCosts?: () => void;
}

/** All six rules with the user's own amounts; one is recommended (FR-19, FR-21). */
export function RuleListScreen({
  onOpen,
  onCustom,
  onZero,
  onBack,
  onEditIncome,
  onEditFixedCosts,
}: RuleListScreenProps): React.JSX.Element {
  const s = useStrings();
  const plan = usePlan();
  const zeroToPlan = plan.base !== null && plan.base.toPlan === 0;
  const needsEdit =
    zeroToPlan ||
    plan.error?.kind === 'shortfall' ||
    plan.error?.kind === 'no_income';

  return (
    <Screen
      testID="rule-list"
      title={plan.current ? s.change.title : s.plan.chooseTitle}
      subtitle={
        plan.base
          ? s.plan.chooseSubtitle(formatRupees(plan.base.toPlan))
          : undefined
      }
      onBack={onBack}
    >
      {plan.loading ? <ActivityIndicator /> : null}
      {plan.error ? <PlanProblem error={plan.error} /> : null}
      {plan.base ? (
        <AppText
          testID="plan-breakdown"
          variant="bodyMedium"
          color="onSurfaceVariant"
        >
          {s.plan.breakdown(
            formatRupees(plan.base.income),
            formatRupees(plan.base.monthlyFixed),
            formatRupees(plan.base.toPlan),
          )}
        </AppText>
      ) : null}
      {needsEdit ? (
        <Card testID="plan-zero-warning" style={styles.card}>
          {zeroToPlan ? (
            <AppText variant="bodyMedium" color="error">
              {s.plan.zeroToPlan}
            </AppText>
          ) : null}
          {onEditIncome || onEditFixedCosts ? (
            <View style={styles.editActions}>
              {onEditIncome ? (
                <Button
                  testID="plan-edit-income"
                  variant="secondary"
                  label={s.plan.editIncome}
                  onPress={onEditIncome}
                />
              ) : null}
              {onEditFixedCosts ? (
                <Button
                  testID="plan-edit-fixed"
                  variant="secondary"
                  label={s.plan.editFixedCosts}
                  onPress={onEditFixedCosts}
                />
              ) : null}
            </View>
          ) : null}
        </Card>
      ) : null}
      {plan.zeroRecommended ? <ZeroCard recommended onPress={onZero} /> : null}
      {plan.options.map(o => (
        <RuleCard key={o.key} option={o} onPress={() => onOpen(o.key)} />
      ))}
      {plan.base ? (
        <>
          <OtherCard
            testID="rule-custom"
            title={s.plan.rules.custom.name}
            body={s.plan.rules.custom.about}
            onPress={onCustom}
          />
          {plan.zeroRecommended ? null : (
            <>
              <AppText
                variant="labelMedium"
                color="onSurfaceVariant"
                style={styles.section}
              >
                {s.plan.advanced.toUpperCase()}
              </AppText>
              <ZeroCard onPress={onZero} />
            </>
          )}
        </>
      ) : null}
    </Screen>
  );
}

function RuleCard({
  option,
  onPress,
}: {
  option: RuleOption;
  onPress: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const { rule, summary } = option;
  return (
    <Pressable
      testID={`rule-${option.key}`}
      accessibilityRole="button"
      onPress={onPress}
    >
      <Card
        style={[
          styles.card,
          option.recommended && [
            styles.picked,
            { borderColor: colors.primary },
          ],
        ]}
      >
        {option.recommended ? (
          <View
            style={[styles.badge, { backgroundColor: colors.primaryContainer }]}
          >
            <AppText variant="labelMedium" color="onPrimaryContainer">
              {s.plan.recommended}
            </AppText>
          </View>
        ) : null}
        <View style={styles.titleRow}>
          <AppText variant="titleLarge" style={styles.grow}>
            {ruleName(s, rule)}
          </AppText>
          <AppText variant="titleMedium" color="onSurfaceVariant">
            ›
          </AppText>
        </View>
        <View style={styles.pills}>
          {(rule.buckets ?? []).map((b, i) => (
            <View
              key={`${b.name}-${i}`}
              style={[styles.pill, { backgroundColor: colors.surfaceVariant }]}
            >
              <BucketDot kind={b.kind} size={6} />
              <AppText variant="labelMedium">
                {bucketName(s, b.name)} {percentOf(b.bp)}
              </AppText>
            </View>
          ))}
        </View>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {ruleText(s, rule.id).about}
        </AppText>
        <AppText variant="labelLarge" color="primary">
          {formatRupees(summary.spend.day)} {s.plan.perDay} ·{' '}
          {formatRupees(summary.setAside.month)}{' '}
          {s.plan.youSetAside.toLowerCase()}
        </AppText>
      </Card>
    </Pressable>
  );
}

function OtherCard({
  testID,
  title,
  body,
  onPress,
  recommended = false,
}: {
  testID: string;
  title: string;
  body: string;
  onPress: () => void;
  recommended?: boolean;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  return (
    <Pressable testID={testID} accessibilityRole="button" onPress={onPress}>
      <Card
        style={[
          styles.card,
          recommended && [styles.picked, { borderColor: colors.primary }],
        ]}
      >
        {recommended ? (
          <View
            style={[styles.badge, { backgroundColor: colors.primaryContainer }]}
          >
            <AppText variant="labelMedium" color="onPrimaryContainer">
              {s.plan.recommended}
            </AppText>
          </View>
        ) : null}
        <View style={styles.titleRow}>
          <AppText variant="titleLarge" style={styles.grow}>
            {title}
          </AppText>
          <AppText variant="titleMedium" color="onSurfaceVariant">
            ›
          </AppText>
        </View>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {body}
        </AppText>
      </Card>
    </Pressable>
  );
}

function ZeroCard({
  onPress,
  recommended = false,
}: {
  onPress: () => void;
  recommended?: boolean;
}) {
  const s = useStrings();
  return (
    <OtherCard
      testID="rule-zero"
      title={s.plan.rules.zero.name}
      body={s.plan.rules.zero.about}
      onPress={onPress}
      recommended={recommended}
    />
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 2,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
  },
  section: { marginTop: spacing.lg },
  picked: { borderWidth: 2 },
  editActions: { gap: spacing.xs },
});
