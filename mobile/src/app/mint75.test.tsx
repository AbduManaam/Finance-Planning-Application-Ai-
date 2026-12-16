import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { PayPlanStore } from '../core/store/store';
import { PlanMath } from '../domain/plan';
import { I18nProvider } from '../i18n';
import { recordedEngine } from '../test/fakeEngine';
import { ARJUN, fakeStoreTransport } from '../test/fakeStore';
import { DebugScreens, MINT_75_CATALOG } from './DebugScreens';
import { navigationState, resumeStack } from './routes';
import { PermissionsScreen } from '../features/onboarding/screens/PermissionsScreen';
import { WelcomeScreen } from '../features/onboarding/screens/WelcomeScreen';
import { ActivityScreen } from '../features/plan/screens/ActivityScreen';
import { AddExpenseScreen } from '../features/plan/screens/AddExpenseScreen';
import { AffordResultScreen } from '../features/plan/screens/AffordResultScreen';
import { BillsScreen } from '../features/plan/screens/BillsScreen';
import { CalendarScreen } from '../features/plan/screens/CalendarScreen';
import { ChangeTimingScreen } from '../features/plan/screens/ChangeTimingScreen';
import { ExpenseConfirmScreen } from '../features/plan/screens/ExpenseConfirmScreen';
import { GoalCheckScreen } from '../features/plan/screens/GoalCheckScreen';
import { GoalDetailScreen } from '../features/plan/screens/GoalDetailScreen';
import { GoalPreviewScreen } from '../features/plan/screens/GoalPreviewScreen';
import { GoalsOverviewScreen } from '../features/plan/screens/GoalsOverviewScreen';
import { PlanHistoryScreen } from '../features/plan/screens/PlanHistoryScreen';
import { PlanOverviewScreen } from '../features/plan/screens/PlanOverviewScreen';
import { RuleSetupScreen } from '../features/plan/screens/RuleSetupScreen';
import { StreakScreen } from '../features/plan/screens/StreakScreen';
import { TransactionDetailScreen } from '../features/plan/screens/TransactionDetailScreen';
import { VoiceEntryScreen } from '../features/plan/screens/VoiceEntryScreen';
import { PlanProvider } from '../features/plan/hooks/usePlan';
import { ForecastScreen } from '../features/insights/screens/ForecastScreen';
import { SubscriptionsScreen } from '../features/insights/screens/SubscriptionsScreen';
import { ScanCheckScreen } from '../features/scanpay/screens/ScanCheckScreen';
import { AppLockScreen } from '../features/lock/screens/AppLockScreen';
import { IgnoredRulesScreen } from '../features/sms/screens/IgnoredRulesScreen';
import { DeleteAccountScreen } from '../features/settings/screens/DeleteAccountScreen';
import { FloorScreen } from '../features/settings/screens/FloorScreen';
import { PrivacyDataScreen } from '../features/settings/screens/PrivacyDataScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { WidgetPreviewScreen } from '../features/settings/screens/WidgetPreviewScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../core/specs/NativePayPlanEngine', () => ({
  __esModule: true,
  default: { call: jest.fn(), contractVersion: () => 1 },
}));
jest.mock('../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async () => JSON.stringify({ ok: true, result: [] })),
    onChanged: jest.fn(() => ({ remove: jest.fn() })),
  },
}));
jest.mock('../core/specs/NativePayPlanLock', () => ({
  __esModule: true,
  default: {
    isAvailable: () => true,
    isLocked: () => false,
    authenticate: async () => true,
    onLockChanged: () => ({ remove: () => {} }),
  },
}));
jest.mock('../core/specs/NativePayPlanScanPay', () => ({
  __esModule: true,
  default: {
    scanQr: jest.fn(),
    scanQrFromGallery: jest.fn(),
    openUpiApp: jest.fn(),
  },
}));
jest.mock('../core/specs/NativePayPlanSpeech', () => ({
  __esModule: true,
  default: {
    canListen: () => true,
    start: jest.fn(),
    stop: jest.fn(),
    cancel: jest.fn(),
    addListener: jest.fn(),
  },
}));
jest.mock('../core/specs/NativePayPlanShare', () => ({
  __esModule: true,
  default: {
    shareCsv: jest.fn(async () => true),
    shareWorkbook: jest.fn(async () => true),
  },
}));
jest.mock('../core/specs/NativePayPlanWidget', () => ({
  __esModule: true,
  default: { update: jest.fn(), clear: jest.fn() },
}));
jest.mock('../core/specs/NativePayPlanSms', () => ({
  __esModule: true,
  default: {
    permitted: () => false,
    requestPermission: async () => false,
    catchUp: async () => 0,
    clearNotifications: jest.fn(),
  },
}));
jest.mock('../core/specs/NativePayPlanAlerts', () => ({
  __esModule: true,
  default: {
    allowed: () => true,
    requestPermission: async () => true,
    schedule: jest.fn(),
    cancelAll: jest.fn(),
  },
}));
jest.mock('../core/entitlement', () => ({
  entitlement: { tier: jest.fn(async () => 'trial') },
}));

jest.setTimeout(30000);

const NOV_15 = new Date(2026, 10, 15);
const ARJUN_PLAN = {
  ...ARJUN,
  plans: [
    {
      rule: 'r75',
      splitJson: JSON.stringify({ id: 'r75' }),
      reason: 'onboarding' as const,
      effectiveFrom: '2026-11-15',
    },
  ],
};

async function renderInPlan(ui: React.ReactElement) {
  const fake = fakeStoreTransport(structuredClone(ARJUN_PLAN));
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">
        <PlanProvider
          store={new PayPlanStore(fake.transport)}
          math={new PlanMath(recordedEngine())}
          today={NOV_15}
        >
          {ui}
        </PlanProvider>
      </I18nProvider>,
    );
  });
  return tree!;
}

test('Mint 75 catalog has all 75 unique screens across the 6 Mint groups', () => {
  expect(MINT_75_CATALOG).toHaveLength(75);
  expect(new Set(MINT_75_CATALOG.map(s => s.num)).size).toBe(75);
  expect(new Set(MINT_75_CATALOG.map(s => s.id)).size).toBe(75);
  const counts = MINT_75_CATALOG.reduce<Record<string, number>>((acc, item) => {
    acc[item.group] = (acc[item.group] ?? 0) + 1;
    return acc;
  }, {});
  expect(counts).toEqual({
    'Getting started': 11,
    'Daily money': 10,
    'Plan & rules': 14,
    'Goals & assistant': 7,
    'Tools & Plus': 21,
    'Account & safety': 12,
  });
});

test('Core Mint routes preserve resumeStack and support DebugScreens launcher in __DEV__', async () => {
  expect(resumeStack(null)).toEqual([{ name: 'signIn' }]);
  const navState = navigationState([
    { name: 'welcome' },
    { name: 'home' },
    { name: 'planOverview' },
    { name: 'moreTools' },
  ]);
  expect(navState.routes).toHaveLength(2);

  const onOpen = jest.fn();
  const dbg = await renderInPlan(
    <DebugScreens onOpen={onOpen} onBack={jest.fn()} />,
  );
  expect(JSON.stringify(dbg.toJSON())).toContain('01 · Welcome');
  expect(JSON.stringify(dbg.toJSON())).toContain('75 · Help & support');

  await act(async () => {
    dbg.root.findByProps({ testID: 'debug-screen-22' }).props.onPress();
  });
  expect(onOpen).toHaveBeenCalledWith('planOverview');
});

test('SettingsScreen hides Debug launcher when __DEV__ is false', async () => {
  const g = globalThis as unknown as { __DEV__: boolean };
  const prevDev = g.__DEV__;
  g.__DEV__ = false;
  try {
    const tree = await renderInPlan(
      <SettingsScreen
        onLanguage={jest.fn()}
        onBack={jest.fn()}
        onDebugScreens={jest.fn()}
      />,
    );
    expect(
      tree.root.findAll(n => n.props.testID === 'open-debug-screens'),
    ).toHaveLength(0);
  } finally {
    g.__DEV__ = prevDev;
  }
});

test('Group 1-6 Mint screens render without throwing', async () => {
  const noop = jest.fn();
  const nav = {
    onBack: noop,
    onNotifications: noop,
    onMore: noop,
    onNavHome: noop,
    onNavPlan: noop,
    onNavAsk: noop,
    onNavGoals: noop,
  };
  const sampleSpend = {
    id: 1,
    amountPaise: 24000,
    bucketName: 'Spend',
    bucketKind: 'spend' as const,
    category: 'food',
    note: 'Dosa',
    spentOn: '2026-11-15',
    source: 'manual' as const,
    paymentMethod: 'upi' as const,
  };
  const sampleNewSpend = {
    amount: 24000,
    bucket: { name: 'Spend', kind: 'spend' as const },
    category: 'food',
    note: 'Tea',
    paymentMethod: 'cash' as const,
  };
  const sampleAfford = {
    verdict: 'ok' as const,
    spendLeftAfter: 1785000,
    dailyBefore: 67500,
    dailyAfter: 65000,
  };

  const elements: React.ReactElement[] = [
    <WelcomeScreen onGetStarted={noop} onHaveAccount={noop} />,
    <PermissionsScreen
      smsEnabled={false}
      onToggleSms={noop}
      billsEnabled={true}
      onToggleBills={noop}
      lockEnabled={false}
      lockAvailable={true}
      onToggleLock={noop}
      onContinue={noop}
      onBack={noop}
    />,
    <RuleSetupScreen onChosen={noop} onCompareAll={noop} onBack={noop} />,
    <ActivityScreen
      onAddExpense={noop}
      onSmsReview={noop}
      onOpenSpend={noop}
      {...nav}
    />,
    <TransactionDetailScreen spend={sampleSpend} {...nav} />,
    <AddExpenseScreen onReview={noop} onVoice={noop} {...nav} />,
    <VoiceEntryScreen onParsed={noop} onManual={noop} {...nav} />,
    <ExpenseConfirmScreen
      spend={sampleNewSpend}
      preview={sampleAfford}
      onEdit={noop}
      onSaved={noop}
      {...nav}
    />,
    <CalendarScreen onBills={noop} {...nav} />,
    <BillsScreen onAddCost={noop} onAlerts={noop} {...nav} />,
    <StreakScreen {...nav} />,
    <PlanOverviewScreen
      onChangePlan={noop}
      onManageInputs={noop}
      onRules={noop}
      onHistory={noop}
      onMonthEnd={noop}
      onBack={noop}
      onNotifications={noop}
      onMore={noop}
      onNavHome={noop}
      onNavAsk={noop}
      onNavGoals={noop}
    />,
    <ChangeTimingScreen onChooseRule={noop} {...nav} />,
    <PlanHistoryScreen onChangePlan={noop} {...nav} />,
    <GoalsOverviewScreen
      onOpenGoal={noop}
      onCheckDate={noop}
      onAddGoal={noop}
      onBack={noop}
      onNotifications={noop}
      onMore={noop}
      onNavHome={noop}
      onNavPlan={noop}
      onNavAsk={noop}
    />,
    <GoalDetailScreen onCheckDate={noop} onEditGoal={noop} {...nav} />,
    <GoalCheckScreen onPreview={noop} onEditGoal={noop} {...nav} />,
    <GoalPreviewScreen onEditGoal={noop} {...nav} />,
    <AffordResultScreen
      pricePaise={240000}
      afford={sampleAfford}
      onAskAnother={noop}
      onBackHome={noop}
      {...nav}
    />,
    <ForecastScreen
      planContext={{
        monthlyIncome: 4500000,
        goalsPerMonth: 675000,
        spendBudget: 2025000,
      }}
      deps={{
        entitlement: { tier: async () => 'trial' },
        engine: recordedEngine(),
        store: {
          spends: async () => [],
          currentCycle: async () => null,
          previousCycle: async () => null,
          goals: async () => [],
        },
        subscribe: () => () => {},
        today: () => NOV_15,
      }}
      {...nav}
    />,
    <SubscriptionsScreen
      planContext={{
        monthlyIncome: 4500000,
        goalsPerMonth: 675000,
        spendBudget: 2025000,
      }}
      deps={{
        entitlement: { tier: async () => 'trial' },
        engine: recordedEngine(),
        store: {
          spends: async () => [],
          currentCycle: async () => null,
          previousCycle: async () => null,
          goals: async () => [],
        },
        subscribe: () => () => {},
        today: () => NOV_15,
      }}
      {...nav}
    />,
    <ScanCheckScreen spendLeft={2025000} onOpenScanner={noop} {...nav} />,
    <AppLockScreen lockEnabled={false} onBack={noop} />,
    <IgnoredRulesScreen onBack={noop} />,
    <FloorScreen onBack={noop} />,
    <WidgetPreviewScreen
      dailyPaise={67500}
      spendLeftPaise={2025000}
      daysLeft={19}
      onBack={noop}
    />,
    <PrivacyDataScreen onDelete={noop} onBack={noop} />,
    <DeleteAccountScreen onErased={noop} onBack={noop} />,
  ];

  for (const el of elements) {
    const t = await renderInPlan(el);
    expect(t.toJSON()).toBeTruthy();
  }
});
