import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Chip,
  Sheet,
  TextField,
  formatRupees,
  paiseToInput,
  parseRupees,
  spacing,
} from '../../../ui';
import type { BonusChoice, CycleIncomeResult } from '../hooks/usePlan';
import type { CycleSalaryOptions } from '../hooks/useHome';

const BONUS_CHOICES: BonusChoice[] = ['goals', 'spend', 'ignore'];

export interface SalaryConfirmSheetProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  expectedSalary: number;
  initialAmountPaise: number;
  initialBonusChoice?: BonusChoice | null;
  applyLabel?: string;
  canWaitForRest: boolean;
  allowUseSavings: boolean;
  preview: (
    actualIncome: number,
    bonusChoice?: BonusChoice,
  ) => Promise<CycleIncomeResult | null>;
  onApply: (options: CycleSalaryOptions) => Promise<boolean>;
  onClose: () => void;
  onEditFixedCosts?: () => void;
  onEditIncome?: () => void;
}

/**
 * Confirms the actual salary received for a cycle (FR-39, FR-40):
 * - Extra salary: route the bonus to Goals (Save), Spend, or Ignore.
 * - Partial / lower salary: wait for the rest, or start/adjust with what came.
 * - Shortfall below fixed costs: show the exact gap with Edit fixed costs,
 *   Update income, Wait (when confirming on pay day), or Use your own savings.
 * Never alters the user's usual salary in income_sources.
 */
export function SalaryConfirmSheet({
  visible,
  title,
  subtitle,
  expectedSalary,
  initialAmountPaise,
  initialBonusChoice,
  applyLabel,
  canWaitForRest,
  allowUseSavings,
  preview,
  onApply,
  onClose,
  onEditFixedCosts,
  onEditIncome,
}: SalaryConfirmSheetProps): React.JSX.Element {
  const s = useStrings();
  const [amountText, setAmountText] = useState(
    paiseToInput(initialAmountPaise),
  );
  const [bonusChoice, setBonusChoice] = useState<BonusChoice>(
    initialBonusChoice ?? 'goals',
  );
  const [result, setResult] = useState<CycleIncomeResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setAmountText(paiseToInput(initialAmountPaise));
    setBonusChoice(initialBonusChoice ?? 'goals');
    setResult(null);
    setSaving(false);
    setFailed(false);
  }, [visible, initialAmountPaise, initialBonusChoice]);

  const parsedPaise = parseRupees(amountText);

  useEffect(() => {
    if (!visible) {
      return;
    }
    if (parsedPaise === null) {
      setResult(null);
      return;
    }
    let alive = true;
    preview(parsedPaise, bonusChoice).then(next => {
      if (alive) {
        setResult(next);
      }
    });
    return () => {
      alive = false;
    };
  }, [visible, parsedPaise, bonusChoice, preview]);

  async function submit(options: CycleSalaryOptions): Promise<void> {
    if (saving) {
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      const ok = await onApply(options);
      if (ok) {
        onClose();
      } else {
        setFailed(true);
      }
    } finally {
      setSaving(false);
    }
  }

  function renderFooter(): React.JSX.Element {
    const waitButton =
      canWaitForRest &&
      result &&
      (result.kind === 'lower' || result.kind === 'shortfall') ? (
        <Button
          testID="salary-wait"
          variant="secondary"
          label={s.home.salaryWaitRest(formatRupees(result.shortBy))}
          disabled={saving}
          onPress={onClose}
        />
      ) : null;

    if (!result) {
      return (
        <Button variant="text" label={s.common.cancel} onPress={onClose} />
      );
    }

    if (result.kind === 'shortfall') {
      return (
        <View style={styles.actions}>
          {onEditFixedCosts ? (
            <Button
              testID="salary-edit-fixed"
              label={s.home.salaryEditFixed}
              disabled={saving}
              onPress={() => {
                onClose();
                onEditFixedCosts();
              }}
            />
          ) : null}
          {onEditIncome ? (
            <Button
              testID="salary-edit-income"
              variant="secondary"
              label={s.home.salaryEditIncome}
              disabled={saving}
              onPress={() => {
                onClose();
                onEditIncome();
              }}
            />
          ) : null}
          {waitButton}
          {allowUseSavings ? (
            <Button
              testID="salary-use-savings"
              variant="secondary"
              label={s.home.salaryUseSavings}
              disabled={saving}
              onPress={() =>
                submit({
                  actualIncomePaise: result.actual,
                  bonusChoice: null,
                  coverShortfallFromSavings: true,
                })
              }
            />
          ) : null}
          <Button variant="text" label={s.common.cancel} onPress={onClose} />
        </View>
      );
    }

    const primaryLabel =
      result.kind === 'lower'
        ? canWaitForRest
          ? s.home.salaryStartPart
          : applyLabel ?? s.home.salaryUpdate
        : applyLabel ?? s.home.salaryApply;

    return (
      <View style={styles.actions}>
        <Button
          testID="salary-apply"
          label={primaryLabel}
          disabled={saving}
          onPress={() => {
            if (result.kind === 'exact') {
              return submit({
                actualIncomePaise: null,
                bonusChoice: null,
                coverShortfallFromSavings: false,
              });
            }
            if (result.kind === 'extra') {
              return submit({
                actualIncomePaise: result.actual,
                bonusChoice,
                coverShortfallFromSavings: false,
              });
            }
            return submit({
              actualIncomePaise: result.actual,
              bonusChoice: null,
              coverShortfallFromSavings: false,
            });
          }}
        />
        {waitButton}
        <Button variant="text" label={s.common.cancel} onPress={onClose} />
      </View>
    );
  }

  return (
    <Sheet
      visible={visible}
      title={title ?? s.home.salaryConfirmTitle}
      subtitle={
        subtitle ?? s.home.salaryConfirmSubtitle(formatRupees(expectedSalary))
      }
      onClose={onClose}
      footer={renderFooter()}
    >
      <TextField
        testID="salary-actual-input"
        label={s.home.salaryActualLabel}
        value={amountText}
        onChangeText={setAmountText}
        keyboardType="numeric"
      />
      {result?.kind === 'exact' ? (
        <AppText testID="salary-exact-note" variant="bodyMedium">
          {s.home.salaryExactNote(formatRupees(result.toPlan))}
        </AppText>
      ) : null}
      {result?.kind === 'lower' ? (
        <View testID="salary-lower-box" style={styles.section}>
          <AppText variant="titleMedium" color="warning">
            {s.home.salaryLowerTitle(formatRupees(result.shortBy))}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.salaryLowerNote(
              formatRupees(result.actual),
              formatRupees(result.toPlan),
            )}
          </AppText>
          <Breakdown result={result} />
        </View>
      ) : null}
      {result?.kind === 'extra' ? (
        <View testID="salary-extra-box" style={styles.section}>
          <AppText variant="titleMedium" color="primary">
            {s.home.salaryExtraTitle(formatRupees(result.extra))}
          </AppText>
          <AppText variant="labelLarge">{s.home.salaryExtraPrompt}</AppText>
          <View style={styles.chips}>
            {BONUS_CHOICES.map(choice => (
              <Chip
                key={choice}
                testID={`salary-bonus-${choice}`}
                label={s.home.salaryBonusChoices[choice]}
                selected={choice === bonusChoice}
                onPress={() => setBonusChoice(choice)}
              />
            ))}
          </View>
          <Breakdown result={result} />
          {bonusChoice === 'ignore' ? (
            <AppText
              testID="salary-ignore-note"
              variant="bodyMedium"
              color="onSurfaceVariant"
            >
              {s.home.salaryIgnoreNote(formatRupees(result.extra))}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {result?.kind === 'shortfall' ? (
        <View testID="salary-shortfall-box" style={styles.section}>
          <AppText variant="titleMedium" color="error">
            {s.home.salaryShortfallTitle(formatRupees(result.shortfall))}
          </AppText>
          <AppText variant="bodyMedium">
            {s.home.salaryShortfallBody(
              formatRupees(result.actual),
              formatRupees(result.monthlyFixed),
              formatRupees(result.shortfall),
            )}
          </AppText>
          {allowUseSavings ? (
            <AppText variant="bodyMedium" color="onSurfaceVariant">
              {s.home.salarySavingsNote}
            </AppText>
          ) : null}
        </View>
      ) : null}
      {failed ? (
        <AppText testID="salary-failed" variant="bodyMedium" color="error">
          {s.home.startFailed}
        </AppText>
      ) : null}
    </Sheet>
  );
}

function Breakdown({
  result,
}: {
  result: CycleIncomeResult;
}): React.JSX.Element {
  const s = useStrings();
  return (
    <View testID="salary-breakdown" style={styles.breakdown}>
      <AppText testID="salary-spend-row" variant="bodyMedium">
        {s.home.salarySpendRow(
          formatRupees(result.totals.spend),
          formatRupees(result.spend.day),
        )}
      </AppText>
      <AppText testID="salary-invest-row" variant="bodyMedium">
        {s.home.salaryInvestRow(formatRupees(result.totals.invest))}
      </AppText>
      <AppText testID="salary-save-row" variant="bodyMedium">
        {s.home.salarySaveRow(formatRupees(result.totals.save))}
      </AppText>
      <AppText testID="salary-goals-total" variant="labelLarge">
        {s.home.salaryGoalsTotal(formatRupees(result.goalsPerMonth))}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: { gap: spacing.xs },
  section: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  breakdown: { gap: spacing.xs },
});
