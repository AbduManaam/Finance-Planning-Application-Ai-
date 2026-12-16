import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Goal } from '../../../core/store';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { useGoalLedger, type LedgerMode } from '../hooks/useGoalLedger';

export interface GoalSavingsPanelProps {
  goal: Goal;
}

/**
 * Interactive goal savings & withdrawal form + immutable audit history (Task 04).
 * Stays Free-tier accessible, states explicitly that money is moved externally,
 * and sends all integer-paise changes through the authoritative ledger.
 */
export function GoalSavingsPanel({
  goal,
}: GoalSavingsPanelProps): React.JSX.Element {
  const s = useStrings();
  const t = s.goalLedger;
  const colors = useColors();
  const ledger = useGoalLedger(goal);
  const [mode, setMode] = useState<LedgerMode>('record');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');

  useEffect(() => {
    setAmount('');
    setNote('');
    setMode('record');
  }, [goal.id]);

  const handleSubmit = async () => {
    const parsed = parseRupees(amount);
    const ok = await ledger.submit(mode, parsed, note);
    if (ok) {
      setAmount('');
      setNote('');
    }
  };

  const problemText = ledger.problem ? t.problems[ledger.problem] : null;
  const cycle = ledger.cycleSummary;

  return (
    <View testID="goal-savings-panel" style={styles.wrap}>
      <View
        testID="goal-ledger-instruction"
        style={[styles.notice, { backgroundColor: colors.primaryContainer }]}
      >
        <AppText variant="bodyMedium" color="onPrimaryContainer">
          {t.instruction}
        </AppText>
      </View>

      <AppText
        testID="goal-cycle-recorded"
        variant="bodyMedium"
        color="onSurfaceVariant"
      >
        {cycle
          ? t.cycleRecorded(
              `${cycle.netPaise < 0 ? '-' : ''}${formatRupees(
                Math.abs(cycle.netPaise),
              )}`,
              formatRupees(cycle.contributedPaise),
              formatRupees(cycle.withdrawnPaise),
            )
          : t.noCycleActivity}
      </AppText>

      <Card style={styles.formCard}>
        <View style={styles.chips}>
          <Chip
            testID="goal-mode-record"
            label={t.recordTab}
            selected={mode === 'record'}
            onPress={() => {
              setMode('record');
              ledger.clearFeedback();
            }}
          />
          <Chip
            testID="goal-mode-withdraw"
            label={t.withdrawTab}
            selected={mode === 'withdraw'}
            onPress={() => {
              setMode('withdraw');
              ledger.clearFeedback();
            }}
          />
        </View>

        <TextField
          testID="goal-ledger-amount"
          label={t.amountLabel}
          prefix={s.common.rupee}
          value={amount}
          onChangeText={v => {
            setAmount(v);
            ledger.clearFeedback();
          }}
          keyboardType="decimal-pad"
        />

        <TextField
          testID="goal-ledger-note"
          label={t.noteLabel}
          value={note}
          onChangeText={setNote}
        />

        {problemText ? (
          <AppText
            testID="goal-ledger-problem"
            variant="bodyMedium"
            color="error"
          >
            {problemText}
          </AppText>
        ) : null}

        {ledger.duplicateNotice ? (
          <AppText
            testID="goal-ledger-duplicate"
            variant="bodyMedium"
            color="warning"
          >
            {t.duplicateIgnored}
          </AppText>
        ) : null}

        <Button
          testID="goal-ledger-submit"
          label={mode === 'record' ? t.recordButton : t.withdrawButton}
          busy={ledger.busy}
          disabled={ledger.busy}
          onPress={handleSubmit}
        />
      </Card>

      <View testID="goal-ledger-history" style={styles.historyWrap}>
        <AppText variant="titleMedium">{t.historyTitle}</AppText>
        {ledger.entries.length === 0 ? (
          <AppText
            testID="goal-ledger-empty"
            variant="bodyMedium"
            color="onSurfaceVariant"
          >
            {t.noHistory}
          </AppText>
        ) : (
          ledger.entries.map(entry => {
            const sign = entry.deltaPaise < 0 ? '-' : '+';
            const absAmount = formatRupees(Math.abs(entry.deltaPaise));
            const typeLabel = t.types[entry.type];
            const dateLabel = entry.occurredOn ?? t.migratedDateUnknown;
            const canReverse =
              entry.source !== 'reversal' && !ledger.reversedIds.has(entry.id);
            const alreadyReversed = ledger.reversedIds.has(entry.id);

            return (
              <Card
                key={entry.id}
                testID={`goal-ledger-entry-${entry.id}`}
                style={styles.entryCard}
              >
                <View style={styles.entryTop}>
                  <View style={styles.entryText}>
                    <AppText variant="titleMedium">
                      {t.entryLine(
                        typeLabel,
                        `${sign}${absAmount}`,
                        formatRupees(entry.balanceAfterPaise),
                      )}
                    </AppText>
                    <AppText variant="bodyMedium" color="onSurfaceVariant">
                      {`${dateLabel} · ${entry.source}`}
                    </AppText>
                    {entry.note ? (
                      <AppText variant="bodyMedium" color="onSurfaceVariant">
                        {entry.note}
                      </AppText>
                    ) : null}
                  </View>
                  {canReverse ? (
                    <Button
                      testID={`goal-ledger-undo-${entry.id}`}
                      variant="text"
                      label={t.undo}
                      disabled={ledger.busy}
                      onPress={() => ledger.reverse(entry.id)}
                    />
                  ) : alreadyReversed ? (
                    <AppText
                      testID={`goal-ledger-reversed-${entry.id}`}
                      variant="labelMedium"
                      color="onSurfaceVariant"
                    >
                      {t.reversed}
                    </AppText>
                  ) : null}
                </View>
              </Card>
            );
          })
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  notice: { borderRadius: radius.md, padding: spacing.md },
  formCard: { gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  historyWrap: { gap: spacing.sm },
  entryCard: { gap: spacing.xs },
  entryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  entryText: { flex: 1, gap: spacing.xs },
});
