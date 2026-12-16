import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type {
  BalanceScope,
  BalanceSnapshot,
  FixedCost,
  NewBalanceSnapshot,
  SnapshotGoalCommitmentState,
  SnapshotIncomeState,
  SnapshotSource,
} from '../../../core/store';
import type { FundedCycleResult, PlanMath } from '../../../domain/plan';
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

type SelectableIncomeState = 'received' | 'partial' | 'unreceived';

const SCOPES: BalanceScope[] = ['bank_plus_cash', 'bank_only', 'cash_only'];
const INCOME_STATES: SelectableIncomeState[] = [
  'received',
  'partial',
  'unreceived',
];

export interface AvailableMoneySheetProps {
  visible: boolean;
  source: SnapshotSource;
  fixedCosts: FixedCost[];
  goalsPerMonth: number;
  existingSnapshot: BalanceSnapshot | null;
  currentDaily: number;
  currentSpendLeft: number;
  math: Pick<PlanMath, 'sum'>;
  preview?: (draft: NewBalanceSnapshot) => Promise<FundedCycleResult | null>;
  onApply: (draft: NewBalanceSnapshot) => Promise<boolean>;
  onClear?: () => Promise<boolean>;
  onClose: () => void;
}

/**
 * Optional, resumable user-reported available-money check (Task 06, ADR-0011).
 * Distinguishes unknown (Skip -> Estimated mode) from confirmed ₹0 (`0`).
 * Never alters normal recurring salary or automatically moves real money.
 */
export function AvailableMoneySheet({
  visible,
  source,
  fixedCosts,
  goalsPerMonth,
  existingSnapshot,
  currentDaily,
  currentSpendLeft,
  math,
  preview,
  onApply,
  onClear,
  onClose,
}: AvailableMoneySheetProps): React.JSX.Element {
  const s = useStrings();
  const t = s.home.availableMoney;

  const monthlyCosts = fixedCosts.filter(c => c.repeatMonths === 1);

  const [balanceText, setBalanceText] = useState(
    existingSnapshot ? paiseToInput(existingSnapshot.reportedBalancePaise) : '',
  );
  const [scope, setScope] = useState<BalanceScope>(
    existingSnapshot?.scope ?? 'bank_plus_cash',
  );
  const [incomeState, setIncomeState] = useState<SnapshotIncomeState>(
    existingSnapshot?.incomeState ?? 'received',
  );
  const [unpaidIds, setUnpaidIds] = useState<number[]>([]);
  const [unpaidOverrideText, setUnpaidOverrideText] = useState('0');
  const [periodicText, setPeriodicText] = useState('0');
  const [savedInScopeText, setSavedInScopeText] = useState('0');
  const [goalCommitState, setGoalCommitState] =
    useState<SnapshotGoalCommitmentState>(
      existingSnapshot?.cycleGoalCommitmentState ?? 'included',
    );
  const [goalCommitText, setGoalCommitText] = useState(
    paiseToInput(existingSnapshot?.plannedGoalCommitmentPaise ?? goalsPerMonth),
  );
  const [previewResult, setPreviewResult] = useState<FundedCycleResult | null>(
    null,
  );
  const [invalid, setInvalid] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!visible) {
      return;
    }
    setBalanceText(
      existingSnapshot
        ? paiseToInput(existingSnapshot.reportedBalancePaise)
        : '',
    );
    setScope(existingSnapshot?.scope ?? 'bank_plus_cash');
    setIncomeState(existingSnapshot?.incomeState ?? 'received');
    const preIds = existingSnapshot
      ? existingSnapshot.billItems
          .filter(b => b.status === 'unpaid_included' && b.fixedCostId !== null)
          .map(b => b.fixedCostId as number)
      : [];
    setUnpaidIds(preIds);
    setUnpaidOverrideText(
      existingSnapshot
        ? paiseToInput(existingSnapshot.unpaidBillsIncludedPaise)
        : '0',
    );
    setPeriodicText(
      existingSnapshot
        ? paiseToInput(existingSnapshot.periodicReservesIncludedPaise)
        : '0',
    );
    setSavedInScopeText(
      existingSnapshot ? paiseToInput(existingSnapshot.savedInScopePaise) : '0',
    );
    setGoalCommitState(
      existingSnapshot?.cycleGoalCommitmentState ?? 'included',
    );
    setGoalCommitText(
      paiseToInput(
        existingSnapshot?.plannedGoalCommitmentPaise ?? goalsPerMonth,
      ),
    );
    setInvalid(false);
    setSaving(false);
    setFailed(false);
    setPreviewResult(null);
  }, [visible, existingSnapshot, goalsPerMonth]);

  const toggleBill = async (cost: FixedCost) => {
    const nextIds = unpaidIds.includes(cost.id)
      ? unpaidIds.filter(id => id !== cost.id)
      : [...unpaidIds, cost.id];
    setUnpaidIds(nextIds);
    const amounts = monthlyCosts
      .filter(c => nextIds.includes(c.id))
      .map(c => c.amountPaise);
    if (amounts.length === 0) {
      setUnpaidOverrideText('0');
      return;
    }
    const total = await math.sum(amounts);
    if (total !== null) {
      setUnpaidOverrideText(paiseToInput(total));
    }
  };

  const buildDraft = (): NewBalanceSnapshot | null => {
    const reported = parseRupees(balanceText.trim() === '' ? '' : balanceText);
    if (reported === null || reported < 0) {
      return null;
    }
    const unpaid = parseRupees(unpaidOverrideText || '0');
    const periodic = parseRupees(periodicText || '0');
    const savedInScope = parseRupees(savedInScopeText || '0');
    const plannedGoal = parseRupees(goalCommitText || '0');
    if (
      unpaid === null ||
      unpaid < 0 ||
      periodic === null ||
      periodic < 0 ||
      savedInScope === null ||
      savedInScope < 0 ||
      plannedGoal === null ||
      plannedGoal < 0
    ) {
      return null;
    }
    const billItems = monthlyCosts.map(c => ({
      fixedCostId: c.id,
      nameSnapshot: c.name,
      dueAmountPaise: c.amountPaise,
      status: unpaidIds.includes(c.id)
        ? ('unpaid_included' as const)
        : ('paid_before_snapshot' as const),
    }));
    const billsState =
      unpaid === 0
        ? ('all_paid' as const)
        : unpaidIds.length === monthlyCosts.length && monthlyCosts.length > 0
        ? ('none_paid' as const)
        : ('some_unpaid' as const);

    return {
      scope,
      reportedBalancePaise: reported,
      incomeState,
      billsState,
      unpaidBillsIncludedPaise: unpaid,
      periodicReservesIncludedPaise: periodic,
      savedInScopePaise: savedInScope,
      cycleGoalCommitmentState: goalCommitState,
      plannedGoalCommitmentPaise:
        goalCommitState === 'included' ? plannedGoal : 0,
      source,
      billItems,
    };
  };

  useEffect(() => {
    if (!visible || !preview) {
      return;
    }
    const draft = buildDraft();
    if (!draft) {
      setPreviewResult(null);
      return;
    }
    let alive = true;
    preview(draft).then(res => {
      if (alive) {
        setPreviewResult(res);
      }
    });
    return () => {
      alive = false;
    };
    // Re-evaluate Go preview whenever inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    visible,
    balanceText,
    scope,
    incomeState,
    unpaidOverrideText,
    periodicText,
    savedInScopeText,
    goalCommitState,
    goalCommitText,
  ]);

  const submit = async () => {
    const draft = buildDraft();
    if (!draft) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSaving(true);
    setFailed(false);
    try {
      const ok = await onApply(draft);
      if (ok) {
        onClose();
      } else {
        setFailed(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const clear = async () => {
    if (!onClear) {
      onClose();
      return;
    }
    setSaving(true);
    setFailed(false);
    try {
      const ok = await onClear();
      if (ok) {
        onClose();
      } else {
        setFailed(true);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title={t.title}
      subtitle={t.subtitle}
      onClose={onClose}
      footer={
        <View style={styles.footer}>
          <Button
            testID="avail-apply"
            label={t.apply}
            disabled={saving}
            onPress={submit}
          />
          {existingSnapshot && onClear ? (
            <Button
              testID="avail-clear"
              variant="secondary"
              label={t.clear}
              disabled={saving}
              onPress={clear}
            />
          ) : (
            <Button
              testID="avail-skip"
              variant="text"
              label={t.skip}
              disabled={saving}
              onPress={onClose}
            />
          )}
        </View>
      }
    >
      <TextField
        testID="avail-balance-input"
        label={t.balanceLabel}
        value={balanceText}
        onChangeText={text => {
          setBalanceText(text);
          setInvalid(false);
        }}
        keyboardType="numeric"
      />
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {t.balanceHint}
      </AppText>

      <AppText variant="labelLarge">{t.scopeLabel}</AppText>
      <View style={styles.chips}>
        {SCOPES.map(item => (
          <Chip
            key={item}
            testID={`avail-scope-${item}`}
            label={t.scopes[item]}
            selected={scope === item}
            onPress={() => setScope(item)}
          />
        ))}
      </View>

      <AppText variant="labelLarge">{t.incomeLabel}</AppText>
      <View style={styles.chips}>
        {INCOME_STATES.map(item => (
          <Chip
            key={item}
            testID={`avail-income-${item}`}
            label={t.incomeStates[item]}
            selected={incomeState === item}
            onPress={() => setIncomeState(item)}
          />
        ))}
      </View>

      {monthlyCosts.length > 0 ? (
        <View style={styles.section}>
          <AppText variant="labelLarge">{t.billsLabel}</AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {t.billsHint}
          </AppText>
          <View style={styles.chips}>
            {monthlyCosts.map(cost => (
              <Chip
                key={cost.id}
                testID={`avail-bill-${cost.id}`}
                label={`${cost.name} ${formatRupees(cost.amountPaise)}`}
                selected={unpaidIds.includes(cost.id)}
                onPress={() => toggleBill(cost)}
              />
            ))}
          </View>
        </View>
      ) : null}

      <TextField
        testID="avail-unpaid-input"
        label={t.unpaidLabel}
        value={unpaidOverrideText}
        onChangeText={setUnpaidOverrideText}
        keyboardType="numeric"
      />

      <TextField
        testID="avail-periodic-input"
        label={t.periodicLabel}
        value={periodicText}
        onChangeText={setPeriodicText}
        keyboardType="numeric"
      />

      <TextField
        testID="avail-saved-input"
        label={t.savedInScopeLabel}
        value={savedInScopeText}
        onChangeText={setSavedInScopeText}
        keyboardType="numeric"
      />

      <AppText variant="labelLarge">{t.goalCommitLabel}</AppText>
      <View style={styles.chips}>
        <Chip
          testID="avail-goal-included"
          label={t.goalCommitIncluded}
          selected={goalCommitState === 'included'}
          onPress={() => setGoalCommitState('included')}
        />
        <Chip
          testID="avail-goal-outside"
          label={t.goalCommitOutside}
          selected={goalCommitState === 'already_outside'}
          onPress={() => setGoalCommitState('already_outside')}
        />
      </View>

      {goalCommitState === 'included' ? (
        <TextField
          testID="avail-goal-amount-input"
          label={t.goalCommitAmountLabel}
          value={goalCommitText}
          onChangeText={setGoalCommitText}
          keyboardType="numeric"
        />
      ) : null}

      {previewResult ? (
        <View testID="avail-preview" style={styles.previewBox}>
          <AppText variant="labelLarge">{t.previewTitle}</AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {t.previewEstimated(
              formatRupees(currentDaily),
              formatRupees(currentSpendLeft),
            )}
          </AppText>
          <AppText
            testID="avail-preview-funded"
            variant="titleMedium"
            color="primary"
          >
            {t.previewFunded(
              formatRupees(previewResult.daily),
              formatRupees(previewResult.effectiveSpendLeft),
            )}
          </AppText>
        </View>
      ) : null}

      {invalid ? (
        <AppText testID="avail-invalid" variant="bodyMedium" color="error">
          {t.invalidBalance}
        </AppText>
      ) : null}
      {failed ? (
        <AppText testID="avail-failed" variant="bodyMedium" color="error">
          {t.saveFailed}
        </AppText>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  section: { gap: spacing.xs },
  previewBox: { gap: spacing.xs, paddingTop: spacing.xs },
});
