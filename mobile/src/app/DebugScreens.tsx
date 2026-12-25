import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useStrings } from '../i18n';
import {
  Card,
  MintCallout,
  MintHeader,
  MintRow,
  MintSection,
  Screen,
  type FeatureStatus,
} from '../ui';

export interface MintCatalogItem {
  num: number;
  id: string;
  title: string;
  group:
    | 'Getting started'
    | 'Daily money'
    | 'Plan & rules'
    | 'Goals & assistant'
    | 'Tools & Plus'
    | 'Account & safety';
  status: FeatureStatus;
}

export const MINT_75_CATALOG: MintCatalogItem[] = [
  {
    num: 1,
    id: 'welcome',
    title: 'Welcome',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 2,
    id: 'signIn',
    title: 'Sign in',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 3,
    id: 'verifyEmail',
    title: 'Email verification & recovery',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 4,
    id: 'language',
    title: 'Language',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 5,
    id: 'font',
    title: 'Font',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 6,
    id: 'age',
    title: 'Age',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 7,
    id: 'occupation',
    title: 'About you',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 8,
    id: 'income',
    title: 'Income setup',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 9,
    id: 'ruleSetup',
    title: 'Choose your rule',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 10,
    id: 'permissions',
    title: 'Permissions',
    group: 'Getting started',
    status: 'implemented',
  },
  {
    num: 11,
    id: 'setupReview',
    title: 'Ready',
    group: 'Getting started',
    status: 'implemented',
  },

  {
    num: 12,
    id: 'home',
    title: 'Home',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 13,
    id: 'activity',
    title: 'Transactions',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 14,
    id: 'transactionDetail',
    title: 'Transaction detail',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 15,
    id: 'addExpense',
    title: 'Add expense',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 16,
    id: 'voiceEntry',
    title: 'Voice entry',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 17,
    id: 'expenseConfirm',
    title: 'Review expense',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 18,
    id: 'smsReview',
    title: 'Bank SMS review',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 19,
    id: 'calendar',
    title: 'Cash-flow calendar',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 20,
    id: 'bills',
    title: 'Bills & EMIs',
    group: 'Daily money',
    status: 'implemented',
  },
  {
    num: 21,
    id: 'streak',
    title: 'Spending habits',
    group: 'Daily money',
    status: 'implemented',
  },

  {
    num: 22,
    id: 'planOverview',
    title: 'Your plan',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 23,
    id: 'incomesList',
    title: 'Incomes',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 24,
    id: 'incomeEdit',
    title: 'Income edit',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 25,
    id: 'fixedList',
    title: 'Fixed costs',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 26,
    id: 'fixedEdit',
    title: 'Fixed cost edit',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 27,
    id: 'payer',
    title: 'Planning mode',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 28,
    id: 'rules',
    title: 'Rule library',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 29,
    id: 'ruleDetail',
    title: 'Rule detail',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 30,
    id: 'custom',
    title: 'Custom split',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 31,
    id: 'zero',
    title: 'Zero-based',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 32,
    id: 'changeTiming',
    title: 'When should it start?',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 33,
    id: 'changePlan',
    title: 'Review plan change',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 34,
    id: 'planHistory',
    title: 'Plan history',
    group: 'Plan & rules',
    status: 'implemented',
  },
  {
    num: 35,
    id: 'monthEnd',
    title: 'Month-end review',
    group: 'Plan & rules',
    status: 'implemented',
  },

  {
    num: 36,
    id: 'goalsOverview',
    title: 'Your goals',
    group: 'Goals & assistant',
    status: 'implemented',
  },
  {
    num: 37,
    id: 'goalDetail',
    title: 'Goal detail',
    group: 'Goals & assistant',
    status: 'implemented',
  },
  {
    num: 38,
    id: 'goalEdit',
    title: 'Goal edit',
    group: 'Goals & assistant',
    status: 'implemented',
  },
  {
    num: 39,
    id: 'goalCheck',
    title: 'Goal-date check',
    group: 'Goals & assistant',
    status: 'implemented',
  },
  {
    num: 40,
    id: 'goalPreview',
    title: 'Goal adjustment preview',
    group: 'Goals & assistant',
    status: 'implemented',
  },
  {
    num: 41,
    id: 'ask',
    title: 'Ask PayPlan',
    group: 'Goals & assistant',
    status: 'implemented',
  },
  {
    num: 42,
    id: 'affordResult',
    title: 'Purchase check result',
    group: 'Goals & assistant',
    status: 'implemented',
  },

  {
    num: 43,
    id: 'moreTools',
    title: 'More tools',
    group: 'Tools & Plus',
    status: 'implemented',
  },
  {
    num: 44,
    id: 'reports',
    title: 'Reports',
    group: 'Tools & Plus',
    status: 'implemented',
  },
  {
    num: 45,
    id: 'reportDetail',
    title: 'Report detail',
    group: 'Tools & Plus',
    status: 'implemented',
  },
  {
    num: 46,
    id: 'insights',
    title: 'Spending insights',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 47,
    id: 'forecast',
    title: 'Cash-flow forecast',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 48,
    id: 'subscriptions',
    title: 'Subscriptions',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 49,
    id: 'splitBills',
    title: 'Split bills',
    group: 'Tools & Plus',
    status: 'dropped',
  },
  {
    num: 50,
    id: 'receipts',
    title: 'Receipts vault',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 51,
    id: 'packs',
    title: 'Plan Packs',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 52,
    id: 'packDetail',
    title: 'Wedding plan',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 53,
    id: 'packBudget',
    title: 'Wedding budget',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 54,
    id: 'packPayments',
    title: 'Payment timeline',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 55,
    id: 'packVendors',
    title: 'Vendors',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 56,
    id: 'packContributions',
    title: 'Contributions',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 57,
    id: 'packChecklist',
    title: 'Milestones',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 58,
    id: 'packWhatIf',
    title: 'Try a different plan',
    group: 'Tools & Plus',
    status: 'm11',
  },
  {
    num: 59,
    id: 'pricing',
    title: 'Choose what fits',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 60,
    id: 'plusDetails',
    title: 'PayPlan Plus',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 61,
    id: 'scanPay',
    title: 'Scan & Pay',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 62,
    id: 'scanCheck',
    title: 'Scan pre-check',
    group: 'Tools & Plus',
    status: 'plus',
  },
  {
    num: 63,
    id: 'quickAsk',
    title: 'Quick Ask bubble',
    group: 'Tools & Plus',
    status: 'v2',
  },

  {
    num: 64,
    id: 'alerts',
    title: 'Notifications',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 65,
    id: 'settings',
    title: 'Settings',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 66,
    id: 'floor',
    title: 'Daily floor',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 67,
    id: 'smsSettings',
    title: 'SMS & bank alerts',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 68,
    id: 'ignoredRules',
    title: 'Ignore rules',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 69,
    id: 'widget',
    title: 'Daily widget',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 70,
    id: 'appLock',
    title: 'App lock settings',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 71,
    id: 'lockPreview',
    title: 'Lock screen',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 72,
    id: 'backup',
    title: 'Backup & restore',
    group: 'Account & safety',
    status: 'm10',
  },
  {
    num: 73,
    id: 'privacyData',
    title: 'Privacy & data',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 74,
    id: 'deleteAccount',
    title: 'Delete local data',
    group: 'Account & safety',
    status: 'implemented',
  },
  {
    num: 75,
    id: 'support',
    title: 'Help & support',
    group: 'Account & safety',
    status: 'implemented',
  },
];

const GROUPS: MintCatalogItem['group'][] = [
  'Getting started',
  'Daily money',
  'Plan & rules',
  'Goals & assistant',
  'Tools & Plus',
  'Account & safety',
];

const STATUS_BADGE: Record<FeatureStatus, string> = {
  implemented: 'Live',
  plus: 'Plus',
  m10: 'M10',
  m11: 'M11',
  v2: 'V2',
  dropped: 'Dropped',
};

export interface DebugScreensProps {
  onOpen: (id: string) => void;
  onBack: () => void;
}

/** DEV-only QA launcher covering all 75 screens of the 01 · Mint library. */
export function DebugScreens({
  onOpen,
  onBack,
}: DebugScreensProps): React.JSX.Element {
  const s = useStrings();
  const t = s.mint.debugScreen;
  const [groupFilter, setGroupFilter] = useState<
    MintCatalogItem['group'] | 'ALL'
  >('ALL');

  const visibleGroups = groupFilter === 'ALL' ? GROUPS : [groupFilter];

  return (
    <Screen
      testID="mint-debug-screens"
      header={<MintHeader title={s.appName} onBack={onBack} />}
      title={t.title}
      subtitle={`${t.subtitle} (${MINT_75_CATALOG.length})`}
    >
      <MintCallout>
        Dev-only screen launcher. Excluded from release builds via __DEV__.
      </MintCallout>

      {visibleGroups.map(group => {
        const items = MINT_75_CATALOG.filter(i => i.group === group);
        return (
          <React.Fragment key={group}>
            <MintSection
              title={`${group} (${items.length})`}
              actionLabel={groupFilter === 'ALL' ? undefined : 'All'}
              onAction={
                groupFilter === 'ALL' ? undefined : () => setGroupFilter('ALL')
              }
            />
            <Card style={styles.card}>
              {items.map((item, idx) => (
                <MintRow
                  key={`${item.num}-${item.id}`}
                  testID={`debug-screen-${item.num}`}
                  label={`${String(item.num).padStart(2, '0')} · ${item.title}`}
                  detail={item.id}
                  pill={STATUS_BADGE[item.status]}
                  pillTone={
                    item.status === 'dropped'
                      ? 'danger'
                      : item.status === 'implemented' || item.status === 'plus'
                      ? 'default'
                      : 'warn'
                  }
                  onPress={() => onOpen(item.id)}
                  divider={idx < items.length - 1}
                />
              ))}
            </Card>
          </React.Fragment>
        );
      })}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { padding: 0, overflow: 'hidden' },
});
