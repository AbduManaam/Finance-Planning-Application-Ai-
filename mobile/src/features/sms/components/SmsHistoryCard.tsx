import React, { useRef, useState } from 'react';
import { Pressable, StyleSheet, Switch, View } from 'react-native';
import {
  confirmHistory,
  previewHistory,
  type BankHistory,
  type HistoryDays,
} from '../../../core/sms';
import { useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  formatRupees,
  spacing,
  useColors,
} from '../../../ui';

const BATCH = 20;
const MAX_SELECTED = 200;

export function SmsHistoryCard({
  onReview,
  onImported,
}: {
  onReview?: () => void;
  onImported: () => Promise<void>;
}): React.JSX.Element {
  const s = useStrings();
  const t = s.sms;
  const colors = useColors();
  const [days, setDays] = useState<HistoryDays>(30);
  const [result, setResult] = useState<BankHistory | null>(null);
  const [visible, setVisible] = useState(BATCH);
  const [chosen, setChosen] = useState<string[]>([]);
  const [busy, setBusy] = useState<'scan' | 'save' | null>(null);
  const running = useRef(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState<number | null>(null);

  const reset = () => {
    setResult(null);
    setVisible(BATCH);
    setChosen([]);
    setAdded(null);
    setFailed(false);
  };
  const run = async (action: 'scan' | 'save') => {
    if (running.current || (action === 'save' && !chosen.length)) return;
    running.current = true;
    setBusy(action);
    reset();
    try {
      if (action === 'scan') {
        setResult(await previewHistory(days));
      } else {
        const count = await confirmHistory(days, chosen);
        setAdded(count);
        await onImported();
      }
    } catch {
      setFailed(true);
    } finally {
      running.current = false;
      setBusy(null);
    }
  };

  return (
    <Card style={styles.card} testID="sms-history">
      <AppText variant="titleMedium" accessibilityRole="header">
        {t.importTitle}
      </AppText>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {t.importHint}
      </AppText>
      <View style={styles.chips} pointerEvents={busy ? 'none' : 'auto'}>
        {([30, 60, 90] as const).map(n => (
          <Chip
            key={n}
            testID={'history-days-' + n}
            label={t.historyDays(n)}
            selected={days === n}
            onPress={() => {
              if (!running.current && days !== n) {
                reset();
                setDays(n);
              }
            }}
          />
        ))}
      </View>
      <Button
        testID="history-scan"
        variant="secondary"
        label={
          result || added !== null || failed ? t.scanAgain : t.scanMessages
        }
        disabled={!!busy}
        busy={busy === 'scan'}
        onPress={() => run('scan')}
      />
      {busy ? (
        <AppText accessibilityLiveRegion="polite" variant="bodyMedium">
          {busy === 'scan' ? t.scanningHistory : t.importingHistory}
        </AppText>
      ) : null}
      {failed ? (
        <AppText
          variant="bodyMedium"
          color="error"
          accessibilityLiveRegion="polite"
        >
          {t.historyError}
        </AppText>
      ) : null}
      {result ? (
        <>
          <AppText variant="titleMedium" accessibilityLiveRegion="polite">
            {t.scanSummary(result.scanned, result.items.length)}
          </AppText>
          <AppText variant="bodyMedium">
            {t.scanSkipped(result.duplicates, result.ignored, result.other)}
          </AppText>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {t.historySkippedHint}
          </AppText>
          {result.items.length ? (
            <>
              <AppText variant="bodyMedium">{t.historyConfirmHint}</AppText>
              <Button
                testID="history-select"
                variant="text"
                label={
                  chosen.length
                    ? t.clearHistorySelection
                    : t.chooseHistory(
                        Math.min(visible, result.items.length, MAX_SELECTED),
                      )
                }
                onPress={() =>
                  setChosen(
                    chosen.length
                      ? []
                      : result.items
                          .slice(0, Math.min(visible, MAX_SELECTED))
                          .map(i => i.id),
                  )
                }
              />
              {result.items.slice(0, visible).map((item, index) => {
                const checked = chosen.includes(item.id);
                const amount = formatRupees(item.amountPaise);
                const title = item.atm
                  ? t.historyAtm(amount)
                  : item.direction === 'credit'
                  ? item.who
                    ? t.creditFrom(amount, item.who)
                    : t.credit(amount)
                  : item.who
                  ? t.debitAt(amount, item.who)
                  : t.debit(amount);
                return (
                  <Pressable
                    key={item.id}
                    testID={'history-item-' + index}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked }}
                    disabled={!checked && chosen.length >= MAX_SELECTED}
                    onPress={() =>
                      setChosen(current =>
                        current.includes(item.id)
                          ? current.filter(id => id !== item.id)
                          : [...current, item.id],
                      )
                    }
                    style={[styles.row, { borderColor: colors.surfaceVariant }]}
                  >
                    <View style={styles.grow}>
                      <AppText variant="bodyLarge">{title}</AppText>
                      <AppText variant="labelMedium" color="onSurfaceVariant">
                        {item.date}
                        {item.account ? ' · ' + t.account(item.account) : ''}
                      </AppText>
                    </View>
                    <View
                      pointerEvents="none"
                      importantForAccessibility="no-hide-descendants"
                    >
                      <Switch value={checked} />
                    </View>
                  </Pressable>
                );
              })}
              {chosen.length >= MAX_SELECTED ? (
                <AppText variant="bodyMedium">{t.historyLimit}</AppText>
              ) : null}
              {visible < result.items.length ? (
                <Button
                  testID="history-more"
                  variant="text"
                  label={t.historyMore}
                  onPress={() => setVisible(visible + BATCH)}
                />
              ) : null}
              <Button
                testID="history-confirm"
                disabled={!chosen.length}
                label={t.confirmHistory(chosen.length)}
                onPress={() => run('save')}
              />
            </>
          ) : null}
          <Button
            testID="history-cancel"
            variant="text"
            label={s.common.cancel}
            onPress={reset}
          />
        </>
      ) : null}
      {added !== null ? (
        <AppText variant="bodyLarge" accessibilityLiveRegion="polite">
          {t.importedHistory(added)}
        </AppText>
      ) : null}
      {onReview ? (
        <Button
          testID="history-review"
          variant="secondary"
          label={t.reviewHistory}
          onPress={onReview}
          disabled={!!busy}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  grow: { flex: 1 },
});
