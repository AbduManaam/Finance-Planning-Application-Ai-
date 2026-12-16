import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { I18nProvider } from '../../i18n';
import { BackupScreen } from './screens/BackupScreen';
import { MoreToolsScreen } from './screens/MoreToolsScreen';
import { PackBudgetScreen } from './screens/PackBudgetScreen';
import { PackChecklistScreen } from './screens/PackChecklistScreen';
import { PackContributionsScreen } from './screens/PackContributionsScreen';
import { PackDetailScreen } from './screens/PackDetailScreen';
import { PackPaymentsScreen } from './screens/PackPaymentsScreen';
import { PacksScreen } from './screens/PacksScreen';
import { PackVendorsScreen } from './screens/PackVendorsScreen';
import { PackWhatIfScreen } from './screens/PackWhatIfScreen';
import { PlusDetailsScreen } from './screens/PlusDetailsScreen';
import { PricingScreen } from './screens/PricingScreen';
import { QuickAskScreen } from './screens/QuickAskScreen';
import { ReportDetailScreen } from './screens/ReportDetailScreen';
import { ReportsScreen } from './screens/ReportsScreen';
import { SplitBillsScreen } from './screens/SplitBillsScreen';
import { SupportScreen } from './screens/SupportScreen';

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);
jest.mock('../../core/specs/NativePayPlanStore', () => ({
  __esModule: true,
  default: {
    call: jest.fn(async () => JSON.stringify({ ok: true, result: [] })),
    onChanged: jest.fn(() => ({ remove: jest.fn() })),
  },
}));
jest.mock('../../core/specs/NativePayPlanShare', () => ({
  __esModule: true,
  default: {
    shareCsv: jest.fn(async () => true),
    shareWorkbook: jest.fn(async () => true),
  },
}));
jest.mock('../../core/entitlement', () => ({
  entitlement: { tier: jest.fn(async () => 'trial') },
}));

async function renderNode(ui: React.ReactElement) {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await act(async () => {
    tree = ReactTestRenderer.create(
      <I18nProvider language="en">{ui}</I18nProvider>,
    );
  });
  return tree!;
}

test('Tools & Plus Mint screens render and navigate cleanly', async () => {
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

  const more = await renderNode(
    <MoreToolsScreen
      onActivity={noop}
      onCalendar={noop}
      onStreak={noop}
      onReports={noop}
      onPacks={noop}
      onInsights={noop}
      onForecast={noop}
      onSubscriptions={noop}
      onSplitBills={noop}
      onReceipts={noop}
      onScanPay={noop}
      onQuickAsk={noop}
      onPricing={noop}
      onSettings={noop}
      onSupport={noop}
      onDebugScreens={noop}
      {...nav}
    />,
  );
  expect(JSON.stringify(more.toJSON())).toContain('More tools');

  const packTree = await renderNode(
    <PackDetailScreen
      onBudget={noop}
      onPayments={noop}
      onVendors={noop}
      onContributions={noop}
      onChecklist={noop}
      onWhatIf={noop}
      onBack={noop}
    />,
  );
  expect(JSON.stringify(packTree.toJSON())).toContain('M11 · Preview');

  const splitTree = await renderNode(<SplitBillsScreen onBack={noop} />);
  expect(JSON.stringify(splitTree.toJSON())).toContain('Not in v1');

  const quickTree = await renderNode(
    <QuickAskScreen onOpenAsk={noop} onBack={noop} />,
  );
  expect(JSON.stringify(quickTree.toJSON())).toContain('V2 · Future');

  const backupTree = await renderNode(<BackupScreen onBack={noop} />);
  expect(JSON.stringify(backupTree.toJSON())).toContain('M10 · Server planned');

  const allScreens = [
    <ReportsScreen onOpenReport={noop} onMonthEnd={noop} {...nav} />,
    <ReportDetailScreen onMonthEnd={noop} {...nav} />,
    <PacksScreen onOpenWedding={noop} onComparePlus={noop} onBack={noop} />,
    <PackBudgetScreen onBack={noop} />,
    <PackPaymentsScreen onBack={noop} />,
    <PackVendorsScreen onBack={noop} />,
    <PackContributionsScreen onBack={noop} />,
    <PackChecklistScreen onBack={noop} />,
    <PackWhatIfScreen onBack={noop} />,
    <PricingScreen onBrowsePacks={noop} onPlusDetails={noop} onBack={noop} />,
    <PlusDetailsScreen onBrowsePacks={noop} onBack={noop} />,
    <SupportScreen
      onSmsReview={noop}
      onBackup={noop}
      onPrivacy={noop}
      onBack={noop}
    />,
  ];
  for (const el of allScreens) {
    const t = await renderNode(el);
    expect(t.toJSON()).toBeTruthy();
  }
});

test('MoreTools hides debug launcher when __DEV__ is false', async () => {
  const g = globalThis as unknown as { __DEV__: boolean };
  const prevDev = g.__DEV__;
  g.__DEV__ = false;
  try {
    const noop = jest.fn();
    const tree = await renderNode(
      <MoreToolsScreen
        onActivity={noop}
        onCalendar={noop}
        onStreak={noop}
        onReports={noop}
        onPacks={noop}
        onInsights={noop}
        onForecast={noop}
        onSubscriptions={noop}
        onSplitBills={noop}
        onReceipts={noop}
        onScanPay={noop}
        onQuickAsk={noop}
        onPricing={noop}
        onSettings={noop}
        onSupport={noop}
        onDebugScreens={noop}
        onBack={noop}
      />,
    );
    expect(
      tree.root.findAll(n => n.props.testID === 'more-debug-screens'),
    ).toHaveLength(0);
  } finally {
    g.__DEV__ = prevDev;
  }
});
