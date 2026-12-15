import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useLanguage, useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  Screen,
  Sheet,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { BucketList } from '../components/BucketList';
import { GoalCheckCard } from '../components/GoalCheckCard';
import { GoalDates } from '../components/GoalDates';
import { PlanProblem } from '../components/PlanProblem';
import { SalaryConfirmSheet } from '../components/SalaryConfirmSheet';
import { VoiceListeningSheet } from '../components/VoiceListeningSheet';
import { ruleName } from '../components/text';
import type { PlanChoice } from '../hooks/useChangePlan';
import type { SetupItem } from '../hooks/useFinishSetup';
import { useGoalCheck } from '../hooks/useGoalCheck';
import {
  useHome,
  type HomeState,
  type NewSpend,
  type PaymentMethod,
  type Spend,
} from '../hooks/useHome';
import {
  useVoiceSpend,
  type Speech,
  type SpokenSpend,
} from '../hooks/useVoiceSpend';
import {
  usePlan,
  versionRule,
  type Afford,
  type Allocation,
  type PlanVersion,
} from '../hooks/usePlan';

/** Categories offered on Add spend (FR-25); stored by key. */
const CATEGORIES = [
  'food',
  'travel',
  'shopping',
  'bills',
  'health',
  'other',
] as const;
type Category = (typeof CATEGORIES)[number];

const isCategory = (v: string | null): v is Category =>
  CATEGORIES.includes(v as Category);

/** Bank SMS on Home: what waits to be sorted, or the offer to turn it on. */
export interface HomeSms {
  pending: number;
  /** Tracking is off and the user has not said "Not now" lately. */
  offerSetup: boolean;
  onOpen: () => void;
  onSetUp: () => void;
}

/** Home after a plan is chosen (FR-41 safe to spend, FR-54 afford check). */
export function HomeScreen({
  onSettings,
  onChangePlan,
  onChangeTo,
  onCustom,
  onEditGoal,
  onEditIncome,
  onEditFixedCosts,
  onReview,
  onAsk,
  onScanPay,
  onInsights,
  onReceipts,
  setup = [],
  onFinish,
  sms,
  refresh = 0,
  speech,
  onState,
}: {
  /** Shows a Settings button at the top when given. */
  onSettings?: () => void;
  /** Opens the rule list to change the plan (FR-45). */
  onChangePlan?: () => void;
  /** Opens Change plan directly to a suggested rule (FR-17). */
  onChangeTo?: (choice: PlanChoice) => void;
  /** Opens Custom split with prefilled shares (FR-17). */
  onCustom?: (shares?: [number, number, number]) => void;
  /** Opens Goal editing (FR-18). */
  onEditGoal?: () => void;
  /** Opens Income editing (FR-40). */
  onEditIncome?: () => void;
  /** Opens Fixed costs editing (FR-40). */
  onEditFixedCosts?: () => void;
  /** Opens the month-end review (FR-51). */
  onReview?: () => void;
  /** Opens the assistant (FR-54–FR-60). */
  onAsk?: () => void;
  /** Opens Scan & Pay (FR-68). */
  onScanPay?: () => void;
  /** Opens Insights & forecast (M15). */
  onInsights?: () => void;
  /** Opens Bills & receipts vault, optionally linked to one spend (FR-106, M13). */
  onReceipts?: (opts?: {
    spendId?: number;
    prefillTitle?: string;
    prefillAmountPaise?: number;
    prefillCategory?: string | null;
  }) => void;
  /** Skipped onboarding steps to finish (FR-79). */
  setup?: SetupItem[];
  onFinish?: (item: SetupItem) => void;
  /** Bank SMS tracking (FR-27): items to sort, or the offer to set it up. */
  sms?: HomeSms;
  /** Changes when Home comes back into view: spends are read again. */
  refresh?: number;
  /** The phone's speech for Add by voice (FR-26); a fake in tests. */
  speech?: Speech;
  /** Told each time Home's figures change (money alerts, FR-42). */
  onState?: (home: HomeState) => void;
} = {}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const language = useLanguage();
  const plan = usePlan();
  const home = useHome();
  const goalCheck = useGoalCheck(
    home.rule && home.rule.id !== 'zero' ? home.rule : null,
  );
  const voice = useVoiceSpend(speech);
  const [adding, setAdding] = useState(false);
  // What was heard; a new one opens a fresh, filled-in sheet (FR-26).
  const [heard, setHeard] = useState<{ n: number; spend: SpokenSpend } | null>(
    null,
  );
  const [last, setLast] = useState<Afford | null>(null);
  const [salaryMode, setSalaryMode] = useState<'start' | 'adjust' | null>(null);
  const [savingsFailed, setSavingsFailed] = useState(false);
  const [cancelNote, setCancelNote] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const { reload } = home;
  useEffect(() => {
    if (refresh > 0) {
      reload();
    }
  }, [refresh, reload]);
  useEffect(() => {
    onState?.(home);
  }, [home, onState]);

  const shortfallGap =
    home.shortfall > 0
      ? home.shortfall
      : plan.error?.kind === 'shortfall'
      ? plan.error.shortfall
      : 0;
  const shortfallCovered = home.cycle?.coverShortfallFromSavings === true;

  if (plan.error && !(plan.error.kind === 'shortfall' && shortfallCovered)) {
    const gap = plan.error.kind === 'shortfall' ? plan.error.shortfall : 0;
    return (
      <Screen testID="home">
        {onSettings ? (
          <Button
            testID="open-settings"
            variant="text"
            label={`⚙ ${s.home.settings}`}
            onPress={onSettings}
            style={styles.settings}
          />
        ) : null}
        <PlanProblem error={plan.error} />
        {gap > 0 ? (
          <Card testID="home-shortfall" style={styles.setup}>
            <AppText variant="titleMedium" color="error">
              {s.home.salaryShortfallTitle(formatRupees(gap))}
            </AppText>
            <AppText variant="bodyMedium">
              {s.home.salaryShortfallRunning(formatRupees(gap))}
            </AppText>
            {onEditFixedCosts ? (
              <Button
                testID="shortfall-edit-fixed"
                label={s.home.salaryEditFixed}
                onPress={onEditFixedCosts}
              />
            ) : null}
            {onEditIncome ? (
              <Button
                testID="shortfall-edit-income"
                variant="secondary"
                label={s.home.salaryEditIncome}
                onPress={onEditIncome}
              />
            ) : null}
            <Button
              testID="shortfall-use-savings"
              variant="secondary"
              label={s.home.salaryUseSavings}
              onPress={async () => {
                setSavingsFailed(false);
                const ok = home.cycle
                  ? await home.adjustCycleIncome({
                      actualIncomePaise:
                        home.cycle.actualIncomePaise ?? home.expectedSalary,
                      bonusChoice: null,
                      coverShortfallFromSavings: true,
                    })
                  : await home.startMonth({
                      actualIncomePaise: home.expectedSalary,
                      bonusChoice: null,
                      coverShortfallFromSavings: true,
                    });
                setSavingsFailed(!ok);
              }}
            />
            {savingsFailed ? (
              <AppText variant="bodyMedium" color="error">
                {s.home.startFailed}
              </AppText>
            ) : null}
          </Card>
        ) : plan.error.kind === 'no_income' && onEditIncome ? (
          <Button
            testID="shortfall-edit-income"
            label={s.home.salaryEditIncome}
            onPress={onEditIncome}
          />
        ) : null}
      </Screen>
    );
  }
  if (home.loading) {
    return <Screen testID="home" />;
  }
  if (home.failed || home.rule === null) {
    return (
      <Screen testID="home">
        <AppText variant="bodyLarge" color="error">
          {s.home.failed}
        </AppText>
      </Screen>
    );
  }
  const month = s.goal.monthsLong[plan.today.getMonth()];
  const dayLabel = (day: string) => {
    const [, m, d] = day.split('-').map(Number);
    return `${d} ${s.goal.monthsLong[m - 1]}`;
  };
  const nameOf = (v: PlanVersion) => {
    const rule = versionRule(v);
    return rule ? ruleName(s, rule) : v.rule;
  };

  return (
    <Screen
      testID="home"
      title={s.home.hello}
      subtitle={`${month} · ${ruleName(s, home.rule)}`}
    >
      {onSettings ? (
        <Button
          testID="open-settings"
          variant="text"
          label={`⚙ ${s.home.settings}`}
          onPress={onSettings}
          style={styles.settings}
        />
      ) : null}
      {onFinish && setup.length > 0 ? (
        <Card testID="finish-setup" style={styles.setup}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {s.home.finishSetup}
          </AppText>
          {setup.map(item => (
            <Button
              key={item}
              testID={`finish-${item}`}
              variant="secondary"
              label={s.home.setupItems[item]}
              onPress={() => onFinish(item)}
            />
          ))}
        </Card>
      ) : null}
      {onReview && home.reviewDue ? (
        <Card testID="review-due" style={styles.setup}>
          <AppText variant="titleMedium">
            {s.monthEnd.reviewReady(
              s.goal.monthsLong[Number(home.reviewDue.split('-')[1]) - 1],
            )}
          </AppText>
          <Button
            testID="open-review"
            variant="secondary"
            label={s.monthEnd.openReview}
            onPress={onReview}
          />
        </Card>
      ) : null}
      {home.salary !== 'none' && home.nextPayDay ? (
        <Card testID="salary-card" style={styles.setup}>
          <AppText variant="bodyLarge">
            {home.salary === 'late'
              ? s.home.salaryLate(dayLabel(home.nextPayDay))
              : s.home.salaryEarly(dayLabel(home.nextPayDay))}
          </AppText>
          <Button
            testID="start-month"
            variant="secondary"
            label={s.home.startMonth}
            onPress={() => setSalaryMode('start')}
          />
        </Card>
      ) : null}
      {shortfallGap > 0 ? (
        <Card testID="home-shortfall-banner" style={styles.setup}>
          <AppText variant="titleMedium" color="error">
            {s.home.salaryShortfallTitle(formatRupees(shortfallGap))}
          </AppText>
          <AppText variant="bodyMedium">
            {s.home.salaryShortfallRunning(formatRupees(shortfallGap))}
          </AppText>
          <View style={styles.actions}>
            {onEditFixedCosts ? (
              <Button
                testID="shortfall-edit-fixed"
                variant="secondary"
                label={s.home.salaryEditFixed}
                onPress={onEditFixedCosts}
              />
            ) : null}
            {onEditIncome ? (
              <Button
                testID="shortfall-edit-income"
                variant="secondary"
                label={s.home.salaryEditIncome}
                onPress={onEditIncome}
              />
            ) : null}
          </View>
        </Card>
      ) : null}
      {sms && sms.pending > 0 ? (
        <Card testID="sms-to-sort" style={styles.setup}>
          <AppText variant="titleMedium">{s.sms.toSort(sms.pending)}</AppText>
          <Button
            testID="open-sms"
            variant="secondary"
            label={s.sms.sortNow}
            onPress={sms.onOpen}
          />
        </Card>
      ) : sms?.offerSetup ? (
        <Card testID="sms-offer" style={styles.setup}>
          <AppText variant="titleMedium">{s.sms.setupTitle}</AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.sms.homeCardBody}
          </AppText>
          <Button
            testID="sms-set-up"
            variant="secondary"
            label={s.sms.setUp}
            onPress={sms.onSetUp}
          />
        </Card>
      ) : null}
      <View style={[styles.hero, { backgroundColor: colors.primary }]}>
        <AppText variant="labelMedium" color="onPrimary">
          {s.home.safeToday}
        </AppText>
        <AppText testID="home-daily" variant="displaySmall" color="onPrimary">
          {formatRupees(home.daily)}
        </AppText>
        <AppText testID="home-left" variant="bodyMedium" color="onPrimary">
          {s.home.spendLeft(
            formatRupees(home.spendLeft),
            formatRupees(home.spendMonth),
          )}
        </AppText>
        <AppText variant="labelMedium" color="onPrimary">
          {s.home.daysLeft(home.daysLeft)}
        </AppText>
      </View>
      {last ? (
        <Card style={styles.card}>
          <AppText
            testID="home-verdict"
            variant="titleMedium"
            color={last.verdict === 'ok' ? 'primary' : 'warning'}
          >
            {s.home.verdict[last.verdict]}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.dailyChange(
              formatRupees(last.dailyBefore),
              formatRupees(last.dailyAfter),
            )}
          </AppText>
        </Card>
      ) : null}
      {home.cashWallet ? (
        <Card testID="cash-wallet" style={styles.card}>
          <AppText variant="titleMedium" accessibilityRole="header">
            {s.home.cashWalletTitle}
          </AppText>
          <AppText testID="cash-wallet-left" variant="titleLarge">
            {s.home.cashWalletLeft(formatRupees(home.cashWallet.left))}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.cashWalletSummary(
              formatRupees(home.cashWallet.total),
              formatRupees(home.cashWallet.spent),
            )}
          </AppText>
          <Button
            testID="cash-wallet-spend"
            variant="secondary"
            label={s.home.cashWalletSpend}
            onPress={() => {
              setHeard(h => ({
                n: (h?.n ?? 0) + 1,
                spend: {
                  amountPaise: null,
                  note: null,
                  category: null,
                  bucket: null,
                  paymentMethod: 'cash',
                },
              }));
              setAdding(true);
            }}
          />
        </Card>
      ) : null}
      <Button
        testID="add-spend"
        label={`+ ${s.home.addSpend}`}
        onPress={() => {
          setHeard(null);
          setAdding(true);
        }}
      />
      {voice.canListen ? (
        <Button
          testID="add-by-voice"
          variant="secondary"
          label={voice.listening ? s.home.listening : s.home.addByVoice}
          disabled={voice.listening}
          onPress={async () => {
            const spend = await voice.listen(language);
            if (spend !== null) {
              setHeard(h => ({ n: (h?.n ?? 0) + 1, spend }));
              setAdding(true);
            }
          }}
        />
      ) : null}
      {voice.problem ? (
        <View style={styles.card}>
          <AppText
            testID="voice-missed"
            variant="bodyMedium"
            color="onSurfaceVariant"
          >
            {s.home.voiceErrors[voice.problem]}
          </AppText>
          {voice.problem === 'permission_denied' ? (
            <Button
              testID="voice-open-settings"
              variant="secondary"
              label={s.home.voiceOpenSettings}
              onPress={voice.openSettings}
            />
          ) : null}
        </View>
      ) : null}
      {onAsk ? (
        <Button
          testID="open-ask"
          variant="secondary"
          label={s.ask.open}
          onPress={onAsk}
        />
      ) : null}
      {onScanPay ? (
        <Button
          testID="open-scan-pay"
          variant="secondary"
          label={s.scanPay.open}
          onPress={onScanPay}
        />
      ) : null}
      {onInsights ? (
        <Button
          testID="open-insights"
          variant="secondary"
          label={s.insights.open}
          onPress={onInsights}
        />
      ) : null}
      {onReceipts ? (
        <Button
          testID="open-receipts"
          variant="secondary"
          label={s.receipts.open}
          onPress={() => onReceipts()}
        />
      ) : null}
      <AppText variant="titleMedium">{s.home.recent}</AppText>
      {home.spends.length === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.home.noSpends}
        </AppText>
      ) : (
        <Card style={styles.card}>
          {home.spends.map(sp => (
            <SpendRow
              key={sp.id}
              spend={sp}
              onRemove={home.remove}
              onAttachReceipt={
                onReceipts
                  ? () =>
                      onReceipts({
                        spendId: sp.id,
                        prefillTitle: sp.note ?? sp.category ?? sp.bucketName,
                        prefillAmountPaise: sp.amountPaise,
                        prefillCategory: sp.category,
                      })
                  : undefined
              }
            />
          ))}
        </Card>
      )}
      <AppText variant="titleMedium">{s.home.yourPlan}</AppText>
      <BucketList
        buckets={home.buckets}
        rule={home.rule.id === 'zero' ? undefined : home.rule}
      />
      {plan.scheduled ? (
        <Card testID="scheduled-change" style={styles.setup}>
          <AppText variant="titleMedium">{s.change.scheduledTitle}</AppText>
          <AppText variant="bodyLarge">
            {s.change.scheduledBody(
              nameOf(plan.scheduled),
              dayLabel(plan.scheduled.effectiveFrom),
            )}
          </AppText>
          <View style={styles.actions}>
            {onChangePlan ? (
              <Button
                testID="edit-change"
                variant="secondary"
                label={s.change.edit}
                onPress={onChangePlan}
              />
            ) : null}
            <Button
              testID="cancel-change"
              variant="text"
              label={s.change.cancelChange}
              onPress={async () => {
                const r = await plan.cancelScheduled();
                setCancelNote(
                  r === null
                    ? s.change.notSaved
                    : 'alreadyChangedToday' in r
                    ? s.plan.alreadyChangedToday(
                        dayLabel(r.alreadyChangedToday.nextAllowedOn),
                      )
                    : s.change.cancelled,
                );
              }}
            />
          </View>
        </Card>
      ) : null}
      {cancelNote ? (
        <AppText
          testID="cancel-note"
          variant="bodyMedium"
          accessibilityLiveRegion="polite"
        >
          {cancelNote}
        </AppText>
      ) : null}
      {home.expectedSalary > 0 ? (
        <Button
          testID="adjust-salary"
          variant="secondary"
          label={s.home.adjustSalary}
          onPress={() => setSalaryMode('adjust')}
        />
      ) : null}
      {onChangePlan ? (
        <Button
          testID="change-plan-open"
          variant="secondary"
          label={s.change.openChange}
          onPress={onChangePlan}
        />
      ) : null}
      {home.goalDates.length > 0 ? (
        <>
          <GoalDates
            goals={plan.goals.map(g => ({
              name: g.name,
              targetPaise: g.targetPaise,
            }))}
            dates={home.goalDates}
            perMonth={home.goalsPerMonth}
          />
          <GoalCheckCard
            checks={goalCheck.checks}
            dailyFloor={goalCheck.dailyFloor}
            keptIds={goalCheck.keptIds}
            onKeep={goalCheck.keep}
            onApplyRule={
              onChangeTo
                ? (suggested, suggestedName) =>
                    onChangeTo({
                      rule: suggested,
                      name: suggestedName,
                      splitJson: JSON.stringify(suggested),
                    })
                : undefined
            }
            onEditCustom={onCustom}
            onEditGoal={onEditGoal}
          />
        </>
      ) : null}
      {plan.history.length > 1 ? (
        <>
          <Button
            testID="plan-history"
            variant="text"
            label={`${s.change.history} (${plan.history.length})`}
            onPress={() => setShowHistory(v => !v)}
          />
          {showHistory ? (
            <Card style={styles.card}>
              {[...plan.history].reverse().map(v => (
                <View key={v.id} testID={`history-${v.id}`}>
                  <AppText variant="bodyLarge">
                    {s.change.historyRow(nameOf(v), dayLabel(v.effectiveFrom))}
                  </AppText>
                  <AppText variant="labelMedium" color="onSurfaceVariant">
                    {s.change.reasons[v.reason]}
                  </AppText>
                </View>
              ))}
            </Card>
          ) : null}
        </>
      ) : null}
      <SpendSheet
        key={heard?.n ?? 0}
        prefill={heard?.spend ?? null}
        visible={adding}
        buckets={home.buckets}
        onClose={() => setAdding(false)}
        check={home.check}
        onAdd={async (spend, preview) => {
          const ok = await home.add(spend);
          if (ok) {
            setLast(spend.bucket.kind === 'spend' ? preview : null);
            setAdding(false);
          }
          return ok;
        }}
      />
      {voice.listening ? (
        <VoiceListeningSheet
          visible
          hint={s.home.listening}
          partial={voice.partial}
          onStop={voice.stop}
          onCancel={voice.cancel}
        />
      ) : null}
      <SalaryConfirmSheet
        visible={salaryMode !== null}
        title={
          salaryMode === 'start'
            ? s.home.salaryConfirmTitle
            : s.home.adjustSalary
        }
        subtitle={s.home.salaryConfirmSubtitle(
          formatRupees(home.expectedSalary),
        )}
        expectedSalary={home.expectedSalary}
        initialAmountPaise={
          salaryMode === 'adjust'
            ? home.cycle?.actualIncomePaise ?? home.expectedSalary
            : home.expectedSalary
        }
        initialBonusChoice={
          salaryMode === 'adjust' ? home.cycle?.bonusChoice ?? null : null
        }
        applyLabel={
          salaryMode === 'start' ? s.home.salaryApply : s.home.salaryUpdate
        }
        canWaitForRest={salaryMode === 'start'}
        allowUseSavings={true}
        preview={(actual, bonus) =>
          home.previewCycleIncome(actual, bonus, salaryMode === 'start')
        }
        onApply={options =>
          salaryMode === 'start'
            ? home.startMonth(options)
            : home.adjustCycleIncome(options)
        }
        onClose={() => setSalaryMode(null)}
        onEditFixedCosts={onEditFixedCosts}
        onEditIncome={onEditIncome}
      />
    </Screen>
  );
}

/** What a saved spend shows: the note, else its category, else its bucket. */
function SpendRow({
  spend,
  onRemove,
  onAttachReceipt,
}: {
  spend: Spend;
  onRemove: (id: number) => Promise<void>;
  onAttachReceipt?: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const category = isCategory(spend.category)
    ? s.home.categories[spend.category]
    : null;
  const method = spend.paymentMethod
    ? s.home.paymentMethods[spend.paymentMethod]
    : null;
  const what = spend.note ?? category ?? spend.bucketName;
  const amount = formatRupees(spend.amountPaise);
  const details = [
    spend.bucketName,
    category && spend.note ? category : null,
    method,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <View testID={`spend-${spend.id}`} style={styles.row}>
      <View style={styles.rowText}>
        <AppText variant="bodyLarge">{what}</AppText>
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {details}
        </AppText>
      </View>
      <AppText variant="bodyLarge">− {amount}</AppText>
      {onAttachReceipt ? (
        <Button
          testID={`attach-receipt-${spend.id}`}
          variant="text"
          label={s.receipts.attachHint}
          onPress={onAttachReceipt}
          style={styles.remove}
        />
      ) : null}
      <Button
        testID={`remove-spend-${spend.id}`}
        variant="text"
        label="✕"
        accessibilityLabel={s.home.removeLabel(what, amount)}
        onPress={() => onRemove(spend.id)}
        style={styles.remove}
      />
    </View>
  );
}

/** One bucket per name: the buckets a spend can come from. */
function choices(buckets: Allocation[]): Allocation[] {
  const seen = new Set<string>();
  return buckets.filter(b => !seen.has(b.name) && seen.add(b.name));
}

/** Paise as the amount box shows them, by digits only: 20000 → "200", 125050 → "1250.50". */
function amountText(paise: number): string {
  const digits = String(paise);
  const rupees = digits.slice(0, -2) || '0';
  const rest = digits.slice(-2).padStart(2, '0');
  return rest === '00' ? rupees : `${rupees}.${rest}`;
}

function SpendSheet({
  visible,
  prefill,
  buckets,
  onClose,
  check,
  onAdd,
}: {
  visible: boolean;
  /** What was heard by voice: fills the sheet; nothing is saved until Add. */
  prefill: SpokenSpend | null;
  buckets: Allocation[];
  onClose: () => void;
  check: (price: number) => Promise<Afford | null>;
  onAdd: (spend: NewSpend, preview: Afford | null) => Promise<boolean>;
}): React.JSX.Element {
  const s = useStrings();
  const options = choices(buckets);
  const firstSpend = options.find(b => b.kind === 'spend') ?? options[0];
  const [amount, setAmount] = useState(() =>
    prefill?.amountPaise != null ? amountText(prefill.amountPaise) : '',
  );
  const [note, setNote] = useState(prefill?.note ?? '');
  const [bucketName, setBucketName] = useState<string | null>(
    () =>
      (prefill?.bucket && options.find(b => b.kind === prefill.bucket)?.name) ||
      null,
  );
  const [category, setCategory] = useState<Category | null>(
    prefill?.category ?? null,
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | null>(
    prefill?.paymentMethod ?? null,
  );
  const [preview, setPreview] = useState<Afford | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const paise = parseRupees(amount);
  const bucket = options.find(b => b.name === bucketName) ?? firstSpend;
  const fromSpend = bucket?.kind === 'spend';

  useEffect(() => {
    let live = true;
    if (paise === null || paise <= 0 || !fromSpend) {
      setPreview(null);
      return;
    }
    check(paise).then(r => live && setPreview(r));
    return () => {
      live = false;
    };
  }, [paise, check, fromSpend]);

  const add = async () => {
    if (paise === null || paise <= 0) {
      setError(s.problems.AmountInvalid);
      return;
    }
    if (bucket === undefined) {
      return;
    }
    const ok = await onAdd(
      {
        amount: paise,
        bucket: { name: bucket.name, kind: bucket.kind },
        category,
        note: note.trim() === '' ? null : note.trim(),
        paymentMethod,
      },
      preview,
    );
    setFailed(!ok);
    if (ok) {
      setAmount('');
      setNote('');
      setCategory(null);
      setPaymentMethod(null);
      setBucketName(null);
      setError(null);
    }
  };

  return (
    <Sheet
      visible={visible}
      title={s.home.addSpend}
      subtitle={prefill ? s.home.voiceCheck : s.home.addSpendHint}
      onClose={onClose}
      footer={<Button testID="save-spend" label={s.home.add} onPress={add} />}
    >
      <TextField
        testID="spend-amount-input"
        label={s.home.amount}
        prefix={s.common.rupee}
        value={amount}
        onChangeText={setAmount}
        keyboardType="decimal-pad"
        error={error}
      />
      {options.length > 1 ? (
        <View style={styles.preview}>
          <AppText variant="labelLarge">{s.home.fromBucket}</AppText>
          <View style={styles.chips}>
            {options.map(b => (
              <Chip
                key={b.name}
                testID={`spend-bucket-${b.name}`}
                label={b.name}
                selected={b.name === bucket?.name}
                onPress={() => setBucketName(b.name)}
              />
            ))}
          </View>
        </View>
      ) : null}
      <View style={styles.preview}>
        <AppText variant="labelLarge">{s.home.category}</AppText>
        <View style={styles.chips}>
          {CATEGORIES.map(c => (
            <Chip
              key={c}
              testID={`spend-category-${c}`}
              label={s.home.categories[c]}
              selected={c === category}
              onPress={() => setCategory(c === category ? null : c)}
            />
          ))}
        </View>
      </View>
      <View style={styles.preview}>
        <AppText variant="labelLarge">{s.home.paymentMethod}</AppText>
        <View style={styles.chips}>
          {(['cash', 'upi'] as const).map(m => (
            <Chip
              key={m}
              testID={`spend-method-${m}`}
              label={s.home.paymentMethods[m]}
              selected={m === paymentMethod}
              onPress={() => setPaymentMethod(m === paymentMethod ? null : m)}
            />
          ))}
        </View>
      </View>
      <TextField
        testID="spend-label"
        label={s.home.whatFor}
        value={note}
        onChangeText={setNote}
        maxLength={140}
      />
      {preview ? (
        <View style={styles.preview}>
          <AppText
            testID="spend-verdict"
            variant="titleMedium"
            color={preview.verdict === 'ok' ? 'primary' : 'warning'}
          >
            {s.home.verdict[preview.verdict]}
          </AppText>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.dailyChange(
              formatRupees(preview.dailyBefore),
              formatRupees(preview.dailyAfter),
            )}
          </AppText>
        </View>
      ) : null}
      {failed ? (
        <AppText testID="spend-not-saved" variant="bodyMedium" color="error">
          {s.home.notSaved}
        </AppText>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  setup: { gap: spacing.sm },
  hero: {
    borderRadius: radius.lg,
    padding: spacing.xl,
    gap: spacing.xs,
  },
  card: { gap: spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowText: { flex: 1 },
  remove: { minHeight: 32 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  preview: { gap: spacing.xs },
  settings: { alignSelf: 'flex-end', minHeight: 32 },
});
