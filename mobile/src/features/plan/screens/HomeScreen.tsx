import React, { useEffect, useRef, useState } from 'react';
import { Pressable, type ScrollView, StyleSheet, View } from 'react-native';
import { useLanguage, useStrings } from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  MintBottomNav,
  MintHeader,
  MintIcon,
  MintRow,
  Screen,
  Sheet,
  TextField,
  formatRupees,
  parseRupees,
  radius,
  spacing,
  useColors,
} from '../../../ui';
import { AvailableMoneySheet } from '../components/AvailableMoneySheet';
import { BucketList } from '../components/BucketList';
import { GoalCheckCard } from '../components/GoalCheckCard';
import { GoalDates } from '../components/GoalDates';
import { GoalRoadmapSheet } from '../components/GoalRoadmapSheet';
import { HomeActions } from '../components/HomeActions';
import { HomeCalendar } from '../components/HomeCalendar';
import { HomeOverview } from '../components/HomeOverview';
import { PlanProblem } from '../components/PlanProblem';
import { SalaryConfirmSheet } from '../components/SalaryConfirmSheet';
import { VoiceListeningSheet } from '../components/VoiceListeningSheet';
import { ruleName } from '../components/text';
import type { PlanChoice } from '../hooks/useChangePlan';
import type { SetupItem } from '../hooks/useFinishSetup';
import { useGoalCheck } from '../hooks/useGoalCheck';
import {
  firstMonthPoolForCycle,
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
  INVEST_COUNTS,
  usePlan,
  versionRule,
  type Afford,
  type Allocation,
  type GoalSimulation,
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
  onReceipts,
  onInsights,
  onNotifications,
  onMore,
  onActivity,
  onOpenSpend,
  onCalendar: openCalendar,
  onBills,
  onStreak: openStreak,
  onNavPlan,
  onNavGoals,
  setup = [],
  onFinish,
  sms,
  updates,
  refresh = 0,
  speech,
  onState,
}: {
  updates?: {
    calendar: boolean;
    streak: boolean;
    notice: string | undefined;
    dismiss: () => void;
  };
  /** Shows a Settings button at the top when given. */
  onSettings?: () => void;
  /** Opens Notification / Alert preferences from the Mint header bell. */
  onNotifications?: () => void;
  /** Opens More tools hub from the Mint header overflow button. */
  onMore?: () => void;
  /** Opens full Mint Activity screen (#13). */
  onActivity?: () => void;
  /** Opens Mint Transaction detail (#14) when tapping a spend. */
  onOpenSpend?: (spend: Spend) => void;
  /** Opens Mint Cash-flow calendar (#19). */
  onCalendar?: () => void;
  /** Opens Mint Bills & EMIs (#20). */
  onBills?: () => void;
  /** Opens Mint Budget streak (#21). */
  onStreak?: () => void;
  /** Opens Mint Plan overview (#22). */
  onNavPlan?: () => void;
  /** Opens Mint Goals overview (#36). */
  onNavGoals?: () => void;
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
  /** Opens Bills & receipts vault, optionally linked to one spend (FR-106, M13). */
  onReceipts?: (opts?: {
    spendId?: number;
    prefillTitle?: string;
    prefillAmountPaise?: number;
    prefillCategory?: string | null;
  }) => void;
  /** Opens Insights & forecast (M15). */
  onInsights?: () => void;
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
  const onCalendar = updates?.calendar === false ? undefined : openCalendar;
  const onStreak = updates?.streak === false ? undefined : openStreak;
  const s = useStrings();
  const colors = useColors();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const anchors = useRef({ plan: 0, activity: 0, goals: 0 });
  const plan = usePlan();
  const home = useHome();
  const displayName = plan.profile?.displayName?.trim() || null;
  const goalCheck = useGoalCheck(
    home.rule && home.rule.id !== 'zero' ? home.rule : null,
    firstMonthPoolForCycle(home.accounting, home.goalSchedule),
  );
  const [adding, setAdding] = useState(false);
  // What was heard; a new one opens a fresh, filled-in sheet (FR-26).
  const [heard, setHeard] = useState<{ n: number; spend: SpokenSpend } | null>(
    null,
  );
  const [last, setLast] = useState<Afford | null>(null);
  const [salaryMode, setSalaryMode] = useState<'start' | 'adjust' | null>(null);
  const [roadmapIndex, setRoadmapIndex] = useState<number | null>(null);
  const [roadmapSim, setRoadmapSim] = useState<GoalSimulation | null>(null);
  const [roadmapLoading, setRoadmapLoading] = useState(false);
  const [roadmapFailed, setRoadmapFailed] = useState(false);
  const [savingsFailed, setSavingsFailed] = useState(false);
  const [cancelNote, setCancelNote] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [availOpen, setAvailOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const { reload, loadGoalRoadmap } = home;
  const roadmapOpen = roadmapIndex !== null;
  useEffect(() => {
    if (!roadmapOpen) {
      return;
    }
    let alive = true;
    setRoadmapLoading(true);
    setRoadmapFailed(false);
    loadGoalRoadmap().then(res => {
      if (!alive) {
        return;
      }
      setRoadmapLoading(false);
      if (res === null) {
        setRoadmapSim(null);
        setRoadmapFailed(true);
      } else {
        setRoadmapSim(res);
      }
    });
    return () => {
      alive = false;
    };
  }, [roadmapOpen, loadGoalRoadmap, plan.goals]);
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
      <Screen
        testID="home"
        header={
          <MintHeader
            brand
            title={s.appName}
            onSettings={onSettings}
            onProfile={() => setProfileOpen(true)}
            settingsLabel={s.home.settings}
            profileLabel={s.home.profile}
          />
        }
      >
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
        <ProfileSheet
          visible={profileOpen}
          displayName={displayName}
          ageBand={plan.profile?.ageBand ?? null}
          occupation={plan.profile?.occupation ?? null}
          onSaveName={plan.saveDisplayName}
          onOpenSettings={onSettings}
          onClose={() => setProfileOpen(false)}
        />
      </Screen>
    );
  }
  if (home.loading) {
    return <Screen testID="home" />;
  }
  if (home.failed || home.rule === null) {
    return (
      <Screen
        testID="home"
        header={
          <MintHeader
            brand
            title={s.appName}
            onNotifications={onNotifications}
            onSettings={onSettings}
            onMore={onMore}
            settingsLabel={s.home.settings}
            moreLabel={s.mint.moreTools.title}
          />
        }
      >
        <AppText variant="bodyLarge" color="error">
          {s.home.failed}
        </AppText>
        <Button
          testID="home-retry"
          variant="secondary"
          label={s.home.retry}
          onPress={home.reload}
        />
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

  const jumpTo = (y: number) => scroll.current?.scrollTo({ y, animated: true });
  const dates = home.cycle
    ? `${dayLabel(home.cycle.start)} – ${dayLabel(home.cycle.end)}`
    : month;
  return (
    <Screen
      testID="home"
      scrollRef={scroll}
      flushFooter
      header={
        <MintHeader
          brand
          title={s.appName}
          onNotifications={onNotifications}
          onSettings={onSettings}
          onProfile={() => setProfileOpen(true)}
          onMore={onMore}
          settingsLabel={s.home.settings}
          profileLabel={s.home.profile}
          moreLabel={s.mint.moreTools.title}
        />
      }
      footer={
        <MintBottomNav
          active="home"
          onHome={() => jumpTo(0)}
          onPlan={onNavPlan ?? (() => jumpTo(anchors.current.plan))}
          onScanPay={onScanPay}
          scanPayLabel={s.scanPay.open}
          onAsk={onAsk}
          onGoals={
            onNavGoals ??
            (home.goalDates?.length
              ? () => jumpTo(anchors.current.goals)
              : onEditGoal)
          }
          labels={{
            home: s.home.dashboard,
            plan: s.home.planTab,
            ask: s.ask.open,
            goals: s.home.goalsTab,
          }}
          testIDs={{
            home: 'home-top',
            plan: 'home-plan',
            ask: 'open-ask',
            goals: 'home-goals',
          }}
        />
      }
    >
      <View style={styles.intro}>
        <AppText
          variant="headlineMedium"
          accessibilityRole="header"
          style={styles.greeting}
        >
          {displayName ? s.home.helloName(displayName) : s.home.hello}
        </AppText>
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {dates} · {ruleName(s, home.rule)}
        </AppText>
        {!displayName ? (
          <Pressable
            testID="home-ask-name"
            accessibilityRole="button"
            onPress={() => setProfileOpen(true)}
            style={[
              styles.namePrompt,
              {
                backgroundColor: colors.surface,
                borderColor: colors.surfaceVariant,
              },
            ]}
          >
            <MintIcon name="user" color={colors.primary} size={14} />
            <AppText variant="labelMedium" color="primary">
              {s.home.askNamePrompt}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {updates?.notice ? (
        <Card testID="home-announcement" style={styles.setup}>
          <AppText variant="bodyMedium">{updates.notice}</AppText>
          <Button
            testID="dismiss-announcement"
            variant="secondary"
            label={s.common.close}
            onPress={updates.dismiss}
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
      <HomeOverview
        home={home}
        onUpdateAvailableMoney={() => setAvailOpen(true)}
        onMarkBillPaid={id => {
          home.markBillPaid(id);
        }}
      />
      <HomeActions
        items={[
          {
            icon: 'add',
            label: s.home.addSpend,
            id: 'add-spend',
            onPress: () => {
              setHeard(null);
              setAdding(true);
            },
          },
          {
            icon: 'activity',
            label: s.home.activity,
            id: 'open-activity',
            onPress: onActivity ?? (() => jumpTo(anchors.current.activity)),
          },
          {
            icon: 'ask',
            label: s.home.affordCheck,
            id: 'open-afford',
            onPress: onAsk,
          },
        ]}
      />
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
      <View
        style={styles.brandRow}
        onLayout={e => {
          anchors.current.plan = e.nativeEvent.layout.y;
        }}
      >
        <AppText variant="titleMedium" accessibilityRole="header">
          {s.home.buckets}
        </AppText>
        {onChangePlan ? (
          <Button
            variant="text"
            label={s.home.planTab + ' ›'}
            onPress={onChangePlan}
            testID="bucket-plan"
          />
        ) : null}
      </View>
      <BucketList
        buckets={home.buckets}
        rule={home.rule.id === 'zero' ? undefined : home.rule}
      />
      {home.goalDates?.length ? (
        <View
          style={styles.card}
          onLayout={e => {
            anchors.current.goals = e.nativeEvent.layout.y;
          }}
        >
          <GoalDates
            goals={plan.goals.map(g => ({
              id: g.id,
              name: g.name,
              targetPaise: g.targetPaise,
              savedPaise: g.savedPaise,
            }))}
            dates={home.goalDates ?? []}
            perMonth={home.goalsPerMonth}
            onSelectGoal={index => setRoadmapIndex(index)}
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
        </View>
      ) : null}
      <VoiceEntry
        speech={speech}
        onDraft={spend => {
          setHeard(h => ({ n: (h?.n ?? 0) + 1, spend }));
          setAdding(true);
        }}
      />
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
      {updates?.calendar !== false ? <HomeCalendar home={home} /> : null}
      {onCalendar || onBills || onStreak ? (
        <Card style={styles.card}>
          {onCalendar ? (
            <MintRow
              testID="home-open-calendar"
              icon="calendar"
              label={s.mint.calendarScreen.title}
              detail={s.mint.moreTools.calendarSub}
              onPress={onCalendar}
              divider={Boolean(onBills || onStreak)}
            />
          ) : null}
          {onBills ? (
            <MintRow
              testID="home-open-bills"
              icon="list"
              label={s.mint.billsScreen.title}
              detail={s.mint.billsScreen.subtitle}
              amount={formatRupees(home.monthlyFixed ?? 0)}
              onPress={onBills}
              divider={Boolean(onStreak)}
            />
          ) : null}
          {onStreak ? (
            <MintRow
              testID="home-open-streak"
              icon="check"
              label={s.mint.streakScreen.title}
              detail={s.mint.streakScreen.subtitle}
              onPress={onStreak}
              divider={false}
            />
          ) : null}
        </Card>
      ) : null}
      <View style={styles.tools}>
        {home.expectedSalary > 0 ? (
          <Button
            testID="adjust-salary"
            style={styles.tool}
            variant="secondary"
            label={s.home.adjustSalary}
            onPress={() => setSalaryMode('adjust')}
          />
        ) : null}
        {onReceipts ? (
          <Button
            testID="open-receipts"
            style={styles.tool}
            variant="secondary"
            label={s.receipts.open}
            onPress={() => onReceipts()}
          />
        ) : null}
        {onInsights ? (
          <Button
            testID="open-insights"
            style={styles.tool}
            variant="secondary"
            label={s.insights.open}
            onPress={onInsights}
          />
        ) : null}
      </View>
      <View
        onLayout={e => {
          anchors.current.activity = e.nativeEvent.layout.y;
        }}
      >
        <AppText variant="titleMedium" accessibilityRole="header">
          {s.home.recent}
        </AppText>
      </View>
      {home.spends.length === 0 ? (
        <AppText variant="bodyMedium" color="onSurfaceVariant">
          {s.home.noSpends}
        </AppText>
      ) : (
        <View style={styles.card}>
          {home.spends.map(sp => (
            <SpendRow
              key={sp.id}
              spend={sp}
              dateLabel={dayLabel(sp.spentOn)}
              onOpen={onOpenSpend ? () => onOpenSpend(sp) : undefined}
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
        </View>
      )}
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
        activeSnapshotId={home.snapshot?.id ?? null}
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
      <AvailableMoneySheet
        visible={availOpen}
        source="refresh"
        fixedCosts={plan.costs}
        goalsPerMonth={home.goalsPerMonth}
        existingSnapshot={home.snapshot}
        currentDaily={home.daily}
        currentSpendLeft={home.spendLeft}
        math={plan.math}
        preview={home.previewAvailableMoney}
        onApply={home.saveSnapshot}
        onClear={home.snapshot ? home.clearSnapshot : undefined}
        onClose={() => setAvailOpen(false)}
      />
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
      <GoalRoadmapSheet
        visible={roadmapIndex !== null}
        goals={plan.goals.map(g => ({
          id: g.id,
          name: g.name,
          targetPaise: g.targetPaise,
          savedPaise: g.savedPaise,
        }))}
        fullGoals={plan.goals}
        dates={home.goalDates}
        selectedIndex={roadmapIndex ?? 0}
        onSelectIndex={index => setRoadmapIndex(index)}
        simulation={roadmapSim}
        loading={roadmapLoading}
        failed={roadmapFailed}
        schedule={home.goalSchedule?.schedule ?? []}
        fullFirstCycleAssumed={home.goalSchedule?.fullFirstCycleAssumed ?? true}
        isFundedMode={home.accounting?.mode === 'funded'}
        investCounts={INVEST_COUNTS}
        onClose={() => setRoadmapIndex(null)}
      />
      <ProfileSheet
        visible={profileOpen}
        displayName={displayName}
        ageBand={plan.profile?.ageBand ?? null}
        occupation={plan.profile?.occupation ?? null}
        onSaveName={plan.saveDisplayName}
        onOpenSettings={onSettings}
        onClose={() => setProfileOpen(false)}
      />
    </Screen>
  );
}

/** What a saved spend shows: the note, else its category, else its bucket. */
function SpendRow({
  spend,
  dateLabel,
  onOpen,
  onRemove,
  onAttachReceipt,
}: {
  spend: Spend;
  dateLabel: string;
  onOpen?: () => void;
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
    dateLabel,
    what === spend.bucketName ? null : spend.bucketName,
    category && spend.note ? category : null,
    method,
  ]
    .filter(Boolean)
    .join(' · ');
  return (
    <Card testID={`spend-${spend.id}`} style={styles.spendEntry}>
      <View testID={`spend-heading-${spend.id}`} style={styles.spendHeading}>
        <AppText variant="titleMedium" style={styles.spendTitle}>
          {what}
        </AppText>
        <AppText variant="titleMedium" style={styles.spendAmount}>
          − {amount}
        </AppText>
      </View>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {details}
      </AppText>
      <View style={styles.spendActions}>
        {onOpen ? (
          <Button
            testID={`open-spend-${spend.id}`}
            variant="text"
            label={s.home.activity}
            onPress={onOpen}
            style={styles.spendAction}
          />
        ) : null}
        {onAttachReceipt ? (
          <Button
            testID={`attach-receipt-${spend.id}`}
            variant="secondary"
            label={s.receipts.attachHint}
            onPress={onAttachReceipt}
            style={styles.spendAction}
          />
        ) : null}
        <Button
          testID={`remove-spend-${spend.id}`}
          variant="text"
          label={s.home.remove}
          accessibilityLabel={s.home.removeLabel(what, amount)}
          onPress={() => onRemove(spend.id)}
          style={styles.spendAction}
        />
      </View>
    </Card>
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
  activeSnapshotId,
  onClose,
  check,
  onAdd,
}: {
  visible: boolean;
  /** What was heard by voice: fills the sheet; nothing is saved until Add. */
  prefill: SpokenSpend | null;
  buckets: Allocation[];
  activeSnapshotId?: number | null;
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
  const [alreadyInSnapshot, setAlreadyInSnapshot] = useState(false);
  const [preview, setPreview] = useState<Afford | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const paise = parseRupees(amount);
  const bucket = options.find(b => b.name === bucketName) ?? firstSpend;
  const fromSpend = bucket?.kind === 'spend';

  useEffect(() => {
    let live = true;
    if (paise === null || paise <= 0 || !fromSpend || alreadyInSnapshot) {
      setPreview(null);
      return;
    }
    check(paise).then(r => live && setPreview(r));
    return () => {
      live = false;
    };
  }, [paise, check, fromSpend, alreadyInSnapshot]);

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
        ...(alreadyInSnapshot && activeSnapshotId
          ? { includedInSnapshotId: activeSnapshotId }
          : {}),
      },
      preview,
    );
    setFailed(!ok);
    if (ok) {
      setAmount('');
      setNote('');
      setCategory(null);
      setPaymentMethod(null);
      setAlreadyInSnapshot(false);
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
          {(['cash', 'upi', 'credit_card'] as const).map(m => (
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
      {activeSnapshotId ? (
        <Chip
          testID="spend-pre-snapshot-chip"
          label={s.home.availableMoney.alreadyInSnapshotToggle}
          selected={alreadyInSnapshot}
          onPress={() => setAlreadyInSnapshot(v => !v)}
        />
      ) : null}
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
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    alignItems: 'center',
  },
  setup: { gap: spacing.sm },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
  },
  brand: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brandText: { fontSize: 19, fontWeight: '700', letterSpacing: -0.5 },
  intro: { gap: spacing.xs, marginBottom: spacing.xs },
  greeting: {
    fontSize: 26,
    lineHeight: 33,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  namePrompt: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    gap: spacing.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    marginTop: spacing.xs,
  },
  profileMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.xs,
  },
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tool: { flexGrow: 1, flexBasis: 145 },
  card: { gap: spacing.sm },
  spendEntry: { gap: spacing.xs },
  spendHeading: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  spendTitle: { flexGrow: 1, flexBasis: 138, flexShrink: 1 },
  spendAmount: { marginLeft: 'auto', flexShrink: 1, textAlign: 'right' },
  spendActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  spendAction: { minHeight: 44, paddingHorizontal: spacing.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  preview: { gap: spacing.xs },
  settings: { alignSelf: 'flex-end', minHeight: 32 },
});

function ProfileSheet({
  visible,
  displayName,
  ageBand,
  occupation,
  onSaveName,
  onOpenSettings,
  onClose,
}: {
  visible: boolean;
  displayName: string | null;
  ageBand: string | null;
  occupation: string | null;
  onSaveName: (name: string | null) => Promise<boolean>;
  onOpenSettings?: () => void;
  onClose: () => void;
}): React.JSX.Element {
  const s = useStrings();
  const [name, setName] = useState(displayName ?? '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(displayName ?? '');
    }
  }, [visible, displayName]);

  const ageLabel =
    ageBand && ageBand in s.age.bands
      ? s.age.bands[ageBand as keyof typeof s.age.bands]
      : s.home.notSet;
  const occupationLabel =
    occupation && occupation in s.occupation.options
      ? s.occupation.options[occupation as keyof typeof s.occupation.options]
      : s.home.notSet;

  const save = async () => {
    if (saving) {
      return;
    }
    setSaving(true);
    try {
      const ok = await onSaveName(name.trim() || null);
      if (ok) {
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      title={s.home.profileTitle}
      onClose={onClose}
      footer={
        <View style={styles.actions}>
          {onOpenSettings ? (
            <Button
              testID="profile-open-settings"
              variant="secondary"
              label={s.home.settings}
              onPress={() => {
                onClose();
                onOpenSettings();
              }}
            />
          ) : null}
          <Button
            testID="profile-name-save"
            label={s.home.saveName}
            disabled={saving}
            onPress={save}
          />
        </View>
      }
    >
      <TextField
        testID="profile-name-input"
        label={s.home.nameLabel}
        placeholder={s.home.namePlaceholder}
        value={name}
        onChangeText={setName}
        maxLength={60}
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={save}
      />
      <Card style={styles.card}>
        <View style={styles.profileMeta}>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.ageLabel}
          </AppText>
          <AppText variant="labelLarge">{ageLabel}</AppText>
        </View>
        <View style={styles.profileMeta}>
          <AppText variant="bodyMedium" color="onSurfaceVariant">
            {s.home.occupationLabel}
          </AppText>
          <AppText variant="labelLarge">{occupationLabel}</AppText>
        </View>
      </Card>
    </Sheet>
  );
}

// Keep partial speech updates local instead of rerendering Home and its ledger.
function VoiceEntry({
  speech,
  onDraft,
}: {
  speech?: Speech;
  onDraft: (spend: SpokenSpend) => void;
}) {
  const voice = useVoiceSpend(speech);
  const language = useLanguage();
  const s = useStrings();
  if (!voice.canListen) return null;
  return (
    <View style={styles.card}>
      <Button
        testID="add-by-voice"
        variant="secondary"
        label={voice.listening ? s.home.listening : s.home.addByVoice}
        disabled={voice.listening}
        onPress={async () => {
          const spend = await voice.listen(
            language === 'ml'
              ? 'auto-ml'
              : language === 'hi'
              ? 'auto-hi'
              : 'auto-en',
          );
          if (spend !== null) {
            onDraft(spend);
          }
        }}
      />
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
      {voice.listening ? (
        <VoiceListeningSheet
          visible
          hint={s.home.voiceExample}
          partial={voice.partial}
          voiceLanguage={voice.voiceLanguage}
          onVoiceLanguage={voice.switchVoiceLanguage}
          onStop={voice.stop}
          onCancel={voice.cancel}
        />
      ) : null}
    </View>
  );
}
