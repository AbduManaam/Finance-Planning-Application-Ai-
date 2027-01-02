import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  createNavigationContainerRef,
  useFocusEffect,
  type CompositeScreenProps,
  type NavigationProp,
} from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState, Linking, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, EngineContractMismatch } from '../core/engine';
import { onStoreChanged, store, StoreError } from '../core/store';
import { Alert } from 'react-native';
import { SignInScreen } from '../features/auth/screens/SignInScreen';
import { useAppLock } from '../features/lock';
import { AppLockScreen } from '../features/lock/screens/AppLockScreen';
import { LockScreen } from '../features/lock/screens/LockScreen';
import {
  OnboardingProvider,
  needsPayerStep,
  useOnboarding,
} from '../features/onboarding/hooks/useOnboarding';
import { AgeScreen } from '../features/onboarding/screens/AgeScreen';
import { FixedCostsScreen } from '../features/onboarding/screens/FixedCostsScreen';
import { GoalScreen } from '../features/onboarding/screens/GoalScreen';
import { IncomeScreen } from '../features/onboarding/screens/IncomeScreen';
import { FontScreen } from '../features/onboarding/screens/FontScreen';
import { LanguageScreen } from '../features/onboarding/screens/LanguageScreen';
import { OccupationScreen } from '../features/onboarding/screens/OccupationScreen';
import { PayerScreen } from '../features/onboarding/screens/PayerScreen';
import { PermissionsScreen } from '../features/onboarding/screens/PermissionsScreen';
import { WelcomeScreen } from '../features/onboarding/screens/WelcomeScreen';
import type { ChosenPlan } from '../features/plan/components/ChooseRule';
import { SalaryConfirmSheet } from '../features/plan/components/SalaryConfirmSheet';
import { useFinishSetup } from '../features/plan/hooks/useFinishSetup';
import { PlanProvider } from '../features/plan/hooks/usePlan';
import { ActivityScreen } from '../features/plan/screens/ActivityScreen';
import { AddExpenseScreen } from '../features/plan/screens/AddExpenseScreen';
import { AffordResultScreen } from '../features/plan/screens/AffordResultScreen';
import { BillsScreen } from '../features/plan/screens/BillsScreen';
import { CalendarScreen } from '../features/plan/screens/CalendarScreen';
import { ChangePlanScreen } from '../features/plan/screens/ChangePlanScreen';
import { ChangeTimingScreen } from '../features/plan/screens/ChangeTimingScreen';
import { CustomSplitScreen } from '../features/plan/screens/CustomSplitScreen';
import { ExpenseConfirmScreen } from '../features/plan/screens/ExpenseConfirmScreen';
import { GoalCheckScreen } from '../features/plan/screens/GoalCheckScreen';
import { GoalDetailScreen } from '../features/plan/screens/GoalDetailScreen';
import { GoalPreviewScreen } from '../features/plan/screens/GoalPreviewScreen';
import { GoalsOverviewScreen } from '../features/plan/screens/GoalsOverviewScreen';
import { useUpdates } from './useUpdates';
import { HomeScreen } from '../features/plan/screens/HomeScreen';
import { AskScreen } from '../features/plan/screens/AskScreen';
import { MonthEndScreen } from '../features/plan/screens/MonthEndScreen';
import { PlanHistoryScreen } from '../features/plan/screens/PlanHistoryScreen';
import { PlanOverviewScreen } from '../features/plan/screens/PlanOverviewScreen';
import { PlanReadyScreen } from '../features/plan/screens/PlanReadyScreen';
import { RuleDetailScreen } from '../features/plan/screens/RuleDetailScreen';
import { RuleListScreen } from '../features/plan/screens/RuleListScreen';
import { RuleSetupScreen } from '../features/plan/screens/RuleSetupScreen';
import { StreakScreen } from '../features/plan/screens/StreakScreen';
import { TransactionDetailScreen } from '../features/plan/screens/TransactionDetailScreen';
import { VoiceEntryScreen } from '../features/plan/screens/VoiceEntryScreen';
import { ZeroBasedScreen } from '../features/plan/screens/ZeroBasedScreen';
import { ScanCheckScreen } from '../features/scanpay/screens/ScanCheckScreen';
import { ScanPayScreen } from '../features/scanpay/screens/ScanPayScreen';
import { ReceiptsScreen } from '../features/receipts/screens/ReceiptsScreen';
import { ForecastScreen } from '../features/insights/screens/ForecastScreen';
import { InsightsScreen } from '../features/insights/screens/InsightsScreen';
import { SubscriptionsScreen } from '../features/insights/screens/SubscriptionsScreen';
import { DeleteAccountScreen } from '../features/settings/screens/DeleteAccountScreen';
import { FloorScreen } from '../features/settings/screens/FloorScreen';
import { PrivacyDataScreen } from '../features/settings/screens/PrivacyDataScreen';
import { nativeAuthSessionStorage } from '../core/auth';
import { MyAccountScreen } from '../features/settings/screens/MyAccountScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { WidgetPreviewScreen } from '../features/settings/screens/WidgetPreviewScreen';
import { useAlertSettings } from '../features/alerts/hooks/useAlertSettings';
import { AlertsScreen } from '../features/alerts/screens/AlertsScreen';
import { IgnoredRulesScreen } from '../features/sms/screens/IgnoredRulesScreen';
import { useSmsSetup } from '../features/sms/hooks/useSmsSetup';
import { SmsReviewScreen } from '../features/sms/screens/SmsReviewScreen';
import { SmsSettingsScreen } from '../features/sms/screens/SmsSettingsScreen';
import { SmsSetupScreen } from '../features/sms/screens/SmsSetupScreen';
import { BackupScreen } from '../features/tools/screens/BackupScreen';
import { MoreToolsScreen } from '../features/tools/screens/MoreToolsScreen';
import { PackBudgetScreen } from '../features/tools/screens/PackBudgetScreen';
import { PackChecklistScreen } from '../features/tools/screens/PackChecklistScreen';
import { PackContributionsScreen } from '../features/tools/screens/PackContributionsScreen';
import { PackDetailScreen } from '../features/tools/screens/PackDetailScreen';
import { PackPaymentsScreen } from '../features/tools/screens/PackPaymentsScreen';
import { PacksScreen } from '../features/tools/screens/PacksScreen';
import { PackVendorsScreen } from '../features/tools/screens/PackVendorsScreen';
import { PackWhatIfScreen } from '../features/tools/screens/PackWhatIfScreen';
import { PlusDetailsScreen } from '../features/tools/screens/PlusDetailsScreen';
import { PricingScreen } from '../features/tools/screens/PricingScreen';
import { QuickAskScreen } from '../features/tools/screens/QuickAskScreen';
import { ReportDetailScreen } from '../features/tools/screens/ReportDetailScreen';
import { ReportsScreen } from '../features/tools/screens/ReportsScreen';
import { SplitBillsScreen } from '../features/tools/screens/SplitBillsScreen';
import { SupportScreen } from '../features/tools/screens/SupportScreen';
import { lock } from '../core/lock';
import { DebugScreens } from './DebugScreens';
import { homeWidget, syncHomeWidget } from '../core/widget';
import { formatRupees } from '../ui';
import {
  firstMonthPoolForCycle,
  useHome,
  type HomeState,
} from '../features/plan/hooks/useHome';
import { usePlan } from '../features/plan/hooks/usePlan';
import { I18nProvider, en, useStrings, type Language } from '../i18n';
import {
  AppText,
  Button,
  FontProvider,
  Screen,
  ThemeProvider,
  asFont,
  asThemeMode,
  useColors,
  useIsDark,
  type FontChoice,
  type ThemeMode,
} from '../ui';
import {
  navigationState,
  resumeStack,
  type PlanStackParamList,
  type Route,
  type RootStackParamList,
} from './routes';
import { useSmsHome } from './smsHome';
import { replanAlerts, useAlertsSync } from './alertsSync';

/** Our own SMS notifications open this (SmsNotifier.REVIEW_URL). */
const SMS_REVIEW_URL = 'payplan://sms';

const Root = createNativeStackNavigator<RootStackParamList>();
const navigationRef = createNavigationContainerRef<RootStackParamList>();
const Plan = createNativeStackNavigator<PlanStackParamList>();

type RootProps<N extends keyof RootStackParamList> = NativeStackScreenProps<
  RootStackParamList,
  N
>;
type PlanProps<N extends keyof PlanStackParamList> = CompositeScreenProps<
  NativeStackScreenProps<PlanStackParamList, N>,
  NativeStackScreenProps<RootStackParamList>
>;

/** What the app shell knows before the first screen: saved stack, language, lock. */
interface Boot {
  stack: Route[];
  language: Language;
  font: FontChoice;
  appLockEnabled: boolean;
}

/** Reads what the first screen needs; throws StoreError if the data can't be opened. */
async function loadBoot(): Promise<Boot> {
  const profile = await store.profile();
  const step = profile ? profile.onboardingStep : null;
  const hasPlan =
    step === 'done' && (await store.currentPlan(await store.planId())) !== null;
  return {
    stack: resumeStack(step, hasPlan),
    language: profile?.language ?? 'en',
    font: asFont(profile?.font),
    appLockEnabled: profile?.appLockEnabled ?? false,
  };
}

const AppData = React.createContext({ locked: true, reload: () => {} });

function AppRoot(): React.JSX.Element {
  const engineOk = useMemo(() => {
    try {
      engine.checkContract();
      return true;
    } catch (e) {
      if (e instanceof EngineContractMismatch) {
        return false;
      }
      throw e;
    }
  }, []);
  const [boot, setBoot] = useState<Boot | 'loading' | 'unavailable'>('loading');
  const [language, setLanguage] = useState<Language>('en');
  const [font, setFont] = useState<FontChoice>('system');
  const [themeMode, setThemeMode] = useState<ThemeMode>(() =>
    asThemeMode(lock.getThemeMode?.()),
  );
  const [appLockEnabled, setAppLockEnabled] = useState(false);

  const load = useCallback(() => {
    setBoot('loading');
    loadBoot()
      .then(next => {
        setLanguage(next.language);
        setFont(next.font);
        setAppLockEnabled(next.appLockEnabled);
        lock.setPrivacyScreen?.(next.appLockEnabled);
        setBoot(next);
      })
      .catch(e => {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        // Never start an empty app over data that is there but locked
        // (ADR-0005): say so, and let a passing failure be retried.
        setBoot('unavailable');
      });
  }, []);
  useEffect(load, [load]);
  const appData = useMemo(
    () => ({ locked: appLockEnabled, reload: load }),
    [appLockEnabled, load],
  );
  useEffect(() => {
    if (appLockEnabled || boot === 'unavailable') homeWidget.clear();
  }, [appLockEnabled, boot]);

  // The lock setting can change from Settings; follow it.
  useEffect(
    () =>
      onStoreChanged(area => {
        if (area === 'profile') {
          store
            .profile()
            .then(p => {
              const nextLock = p?.appLockEnabled ?? false;
              setAppLockEnabled(nextLock);
              lock.setPrivacyScreen?.(nextLock);
            })
            .catch(() => {});
        }
      }),
    [],
  );

  // A tap on a bank SMS notification opens the review list, once a plan exists.
  const planReady =
    boot !== 'loading' &&
    boot !== 'unavailable' &&
    boot.stack.some(r => r.name === 'home');
  useEffect(() => {
    if (!planReady) {
      return;
    }
    const open = (url: string | null | undefined) => {
      if (url === SMS_REVIEW_URL && navigationRef.isReady()) {
        navigationRef.navigate('plan', { screen: 'smsReview' });
      }
    };
    Linking.getInitialURL()
      .then(open)
      .catch(() => {});
    const sub = Linking.addEventListener('url', e => open(e.url));
    return () => sub.remove();
  }, [planReady]);

  return (
    <SafeAreaProvider>
      <ThemeProvider mode={themeMode}>
        <I18nProvider language={language}>
          <FontProvider font={font}>
            <ThemedShell
              engineOk={engineOk}
              boot={boot}
              load={load}
              appLockEnabled={appLockEnabled}
              appData={appData}
              setLanguage={setLanguage}
              setFont={setFont}
              setThemeMode={setThemeMode}
            />
          </FontProvider>
        </I18nProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function ThemedShell({
  engineOk,
  boot,
  load,
  appLockEnabled,
  appData,
  setLanguage,
  setFont,
  setThemeMode,
}: {
  engineOk: boolean;
  boot: Boot | 'loading' | 'unavailable';
  load: () => void;
  appLockEnabled: boolean;
  appData: { locked: boolean; reload: () => void };
  setLanguage: (l: Language) => void;
  setFont: (f: FontChoice) => void;
  setThemeMode: (m: ThemeMode) => void;
}): React.JSX.Element {
  const isDark = useIsDark();
  const colors = useColors();
  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.background,
        card: colors.surface,
        text: colors.onSurface,
        border: colors.surfaceVariant,
        notification: colors.primary,
      },
    };
  }, [isDark, colors]);

  return (
    <>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      {!engineOk ? (
        <Message text={en.engineFailed} />
      ) : boot === 'loading' ? (
        <Message text="" />
      ) : boot === 'unavailable' ? (
        <DataUnavailable onRetry={load} />
      ) : (
        <Locked enabled={appLockEnabled}>
          <AppData.Provider value={appData}>
            <OnboardingProvider>
              <LanguageSetter.Provider value={setLanguage}>
                <FontSetter.Provider value={setFont}>
                  <ThemeSetter.Provider value={setThemeMode}>
                    <NavigationContainer
                      ref={navigationRef}
                      theme={navTheme}
                      initialState={navigationState(boot.stack)}
                    >
                      <Root.Navigator screenOptions={{ headerShown: false }}>
                        <Root.Screen name="welcome" component={WelcomeRoute} />
                        <Root.Screen name="signIn" component={SignInRoute} />
                        <Root.Screen
                          name="language"
                          component={LanguageRoute}
                        />
                        <Root.Screen name="font" component={FontRoute} />
                        <Root.Screen name="age" component={AgeRoute} />
                        <Root.Screen
                          name="occupation"
                          component={OccupationRoute}
                        />
                        <Root.Screen name="income" component={IncomeRoute} />
                        <Root.Screen name="fixed" component={FixedRoute} />
                        <Root.Screen name="goal" component={GoalRoute} />
                        <Root.Screen name="payer" component={PayerRoute} />
                        <Root.Screen
                          name="permissions"
                          component={PermissionsRoute}
                        />
                        <Root.Screen name="plan" component={PlanRoutes} />
                        <Root.Screen
                          name="settings"
                          component={SettingsRoute}
                        />
                        <Root.Screen
                          name="myAccount"
                          component={MyAccountRoute}
                        />
                        <Root.Screen name="floor" component={FloorRoute} />
                        <Root.Screen
                          name="ignoredRules"
                          component={IgnoredRulesRoute}
                        />
                        <Root.Screen name="widget" component={WidgetRoute} />
                        <Root.Screen name="appLock" component={AppLockRoute} />
                        <Root.Screen
                          name="lockPreview"
                          component={LockPreviewRoute}
                        />
                        <Root.Screen name="backup" component={BackupRoute} />
                        <Root.Screen
                          name="privacyData"
                          component={PrivacyDataRoute}
                        />
                        <Root.Screen
                          name="deleteAccount"
                          component={DeleteAccountRoute}
                        />
                        <Root.Screen name="support" component={SupportRoute} />
                        {__DEV__ ? (
                          <Root.Screen
                            name="debugScreens"
                            component={DebugScreensRoute}
                          />
                        ) : null}
                        <Root.Screen
                          name="setupAge"
                          component={SetupAgeRoute}
                        />
                        <Root.Screen
                          name="setupOccupation"
                          component={SetupOccupationRoute}
                        />
                        <Root.Screen
                          name="setupIncome"
                          component={SetupIncomeRoute}
                        />
                        <Root.Screen
                          name="setupFixed"
                          component={SetupFixedRoute}
                        />
                        <Root.Screen
                          name="setupGoal"
                          component={SetupGoalRoute}
                        />
                        <Root.Screen
                          name="smsSetup"
                          component={SmsSetupRoute}
                        />
                        <Root.Screen
                          name="smsSettings"
                          component={SmsSettingsRoute}
                        />
                        <Root.Screen name="alerts" component={AlertsRoute} />
                      </Root.Navigator>
                    </NavigationContainer>
                  </ThemeSetter.Provider>
                </FontSetter.Provider>
              </LanguageSetter.Provider>
            </OnboardingProvider>
          </AppData.Provider>
        </Locked>
      )}
    </>
  );
}

/**
 * Keeps the app mounted (so nothing typed is lost) but hidden from sight and
 * from screen readers while an unlock is due (FR-3).
 */
function Locked({
  enabled,
  children,
}: {
  enabled: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  const s = useStrings();
  const { gated, unlock } = useAppLock(enabled);
  const [appInactive, setAppInactive] = useState(
    () =>
      AppState.currentState === 'background' ||
      AppState.currentState === 'inactive',
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      setAppInactive(state !== 'active');
    });
    return () => sub.remove();
  }, []);
  const maskScreen = gated || (enabled && appInactive);
  const asking = useRef(false);
  const ask = useCallback(() => {
    if (asking.current) {
      return;
    }
    asking.current = true;
    unlock(s.lock.promptTitle).finally(() => {
      asking.current = false;
    });
  }, [unlock, s.lock.promptTitle]);

  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        importantForAccessibility={maskScreen ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {maskScreen ? (
        <View style={StyleSheet.absoluteFill}>
          <LockScreen autoPrompt={gated && !appInactive} onUnlock={ask} />
        </View>
      ) : null}
    </View>
  );
}

const LanguageSetter = React.createContext<(l: Language) => void>(() => {});
const FontSetter = React.createContext<(f: FontChoice) => void>(() => {});
const ThemeSetter = React.createContext<(m: ThemeMode) => void>(() => {});

/** Starts over at the language screen: nothing to go back to. */
function resetTo(
  navigation: NavigationProp<RootStackParamList>,
  name: 'language',
): void {
  navigation.reset({ index: 0, routes: [{ name }] });
}

function WelcomeRoute({ navigation }: RootProps<'welcome'>): React.JSX.Element {
  return (
    <WelcomeScreen
      onGetStarted={() => navigation.push('language')}
      onHaveAccount={() => navigation.push('signIn')}
    />
  );
}

function PermissionsRoute({
  navigation,
}: RootProps<'permissions'>): React.JSX.Element {
  const sms = useSmsSetup();
  const alerts = useAlertSettings(replanAlerts);
  const { locked, reload } = React.useContext(AppData);
  const s = useStrings();
  const appLock = useAppLock(locked);
  const toRules = useToRules(navigation);
  const [lockOn, setLockOn] = useState(locked);

  return (
    <PermissionsScreen
      smsEnabled={sms.enabled}
      onToggleSms={next => {
        if (next) {
          sms.allow();
        } else {
          sms.turnOff();
        }
      }}
      billsEnabled={alerts.settings.bills}
      onToggleBills={() => alerts.toggle('bills')}
      lockEnabled={lockOn}
      lockAvailable={lock.isAvailable()}
      onToggleLock={async next => {
        if (next) {
          const res = await appLock.enable(s.settings.confirmTitle);
          if (res === 'enabled') {
            setLockOn(true);
            reload();
          }
        } else {
          await appLock.disable();
          setLockOn(false);
          reload();
        }
      }}
      onBack={navigation.goBack}
      onContinue={toRules}
    />
  );
}

function SignInRoute({ navigation }: RootProps<'signIn'>): React.JSX.Element {
  const toLanguage = () => resetTo(navigation, 'language');
  return <SignInScreen onSignedIn={toLanguage} onSkip={toLanguage} />;
}

function LanguageRoute({
  navigation,
}: RootProps<'language'>): React.JSX.Element {
  const setLanguage = React.useContext(LanguageSetter);
  return (
    <LanguageScreen
      onLanguage={setLanguage}
      onDone={() => navigation.push('font')}
    />
  );
}

function FontRoute({ navigation }: RootProps<'font'>): React.JSX.Element {
  const setFont = React.useContext(FontSetter);
  return (
    <FontScreen
      onFont={setFont}
      onBack={navigation.goBack}
      onNext={() => navigation.push('age')}
    />
  );
}

function AgeRoute({ navigation }: RootProps<'age'>): React.JSX.Element {
  return (
    <AgeScreen
      onBack={navigation.goBack}
      onNext={() => navigation.push('occupation')}
    />
  );
}

function OccupationRoute({
  navigation,
}: RootProps<'occupation'>): React.JSX.Element {
  return (
    <OccupationScreen
      onBack={navigation.goBack}
      onNext={() => navigation.push('income')}
    />
  );
}

function IncomeRoute({ navigation }: RootProps<'income'>): React.JSX.Element {
  return (
    <IncomeScreen
      onBack={navigation.goBack}
      onNext={() => navigation.push('fixed')}
    />
  );
}

function FixedRoute({ navigation }: RootProps<'fixed'>): React.JSX.Element {
  return (
    <FixedCostsScreen
      onBack={navigation.goBack}
      onNext={() => navigation.push('goal')}
    />
  );
}

function SettingsRoute({
  navigation,
}: RootProps<'settings'>): React.JSX.Element {
  const setLanguage = React.useContext(LanguageSetter);
  const setFont = React.useContext(FontSetter);
  const setThemeMode = React.useContext(ThemeSetter);
  const [signedIn, setSignedIn] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let active = true;
      nativeAuthSessionStorage
        .loadSession()
        .then(sess => {
          if (active) {
            setSignedIn(sess !== null);
          }
        })
        .catch(() => {
          if (active) {
            setSignedIn(false);
          }
        });
      return () => {
        active = false;
      };
    }, []),
  );
  return (
    <SettingsScreen
      onErased={React.useContext(AppData).reload}
      onLanguage={setLanguage}
      onFont={setFont}
      onThemeMode={setThemeMode}
      onBack={navigation.goBack}
      signedIn={signedIn}
      onSignIn={() => navigation.push('signIn')}
      onMyAccount={() => navigation.push('myAccount')}
      onIncomes={() => navigation.push('setupIncome')}
      onFixedCosts={() => navigation.push('setupFixed')}
      onGoals={() => navigation.push('setupGoal')}
      onSms={() => navigation.push('smsSettings')}
      onAlerts={() => navigation.push('alerts')}
      onFloorScreen={() => navigation.push('floor')}
      onIgnoredRules={() => navigation.push('ignoredRules')}
      onWidget={() => navigation.push('widget')}
      onAppLock={() => navigation.push('appLock')}
      onBackup={() => navigation.push('backup')}
      onPrivacyData={() => navigation.push('privacyData')}
      onDeleteAccount={() => navigation.push('deleteAccount')}
      onSupport={() => navigation.push('support')}
      onDebugScreens={
        __DEV__ ? () => navigation.push('debugScreens') : undefined
      }
    />
  );
}

function MyAccountRoute({
  navigation,
}: RootProps<'myAccount'>): React.JSX.Element {
  return (
    <MyAccountScreen
      onBack={navigation.goBack}
      onSignedOut={navigation.goBack}
      onDeleteAccount={() => navigation.push('deleteAccount')}
    />
  );
}

function FloorRoute({ navigation }: RootProps<'floor'>): React.JSX.Element {
  return (
    <FloorScreen
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function IgnoredRulesRoute({
  navigation,
}: RootProps<'ignoredRules'>): React.JSX.Element {
  return (
    <IgnoredRulesScreen
      onReviewSms={() => navigation.navigate('plan', { screen: 'smsReview' })}
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function WidgetLiveRoute({
  navigation,
}: RootProps<'widget'>): React.JSX.Element {
  const { locked } = React.useContext(AppData);
  const { today } = usePlan();
  const home = useHome();
  const ready =
    !home.loading &&
    !home.failed &&
    home.cycle !== null &&
    home.monthlyFixed !== null &&
    today.toDateString() === new Date().toDateString();

  useEffect(() => {
    if (locked || (!home.loading && !ready)) {
      homeWidget.clear();
    }
  }, [locked, home.loading, ready]);

  return (
    <WidgetPreviewScreen
      dailyPaise={home.daily}
      spendLeftPaise={home.spendLeft}
      daysLeft={home.daysLeft}
      locked={locked}
      ready={ready}
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function WidgetRoute(props: RootProps<'widget'>): React.JSX.Element {
  return (
    <PlanProvider>
      <WidgetLiveRoute {...props} />
    </PlanProvider>
  );
}

function AppLockRoute({ navigation }: RootProps<'appLock'>): React.JSX.Element {
  const { locked, reload } = React.useContext(AppData);
  return (
    <AppLockScreen
      lockEnabled={locked}
      onLockChanged={() => reload()}
      onPreviewLockScreen={() => navigation.push('lockPreview')}
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function LockPreviewRoute({
  navigation,
}: RootProps<'lockPreview'>): React.JSX.Element {
  return <LockScreen onUnlock={navigation.goBack} />;
}

function BackupRoute({ navigation }: RootProps<'backup'>): React.JSX.Element {
  return (
    <BackupScreen
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function PrivacyDataRoute({
  navigation,
}: RootProps<'privacyData'>): React.JSX.Element {
  return (
    <PrivacyDataScreen
      onExport={() => navigation.navigate('plan', { screen: 'reports' })}
      onDelete={() => navigation.push('deleteAccount')}
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function DeleteAccountRoute({
  navigation,
}: RootProps<'deleteAccount'>): React.JSX.Element {
  return (
    <DeleteAccountScreen
      onErased={React.useContext(AppData).reload}
      onBack={navigation.goBack}
      onDone={() => navigation.navigate('settings')}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function SupportRoute({ navigation }: RootProps<'support'>): React.JSX.Element {
  return (
    <SupportScreen
      onSmsReview={() => navigation.navigate('plan', { screen: 'smsReview' })}
      onBackup={() => navigation.push('backup')}
      onPrivacy={() => navigation.push('privacyData')}
      onBack={navigation.goBack}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.navigate('plan', { screen: 'moreTools' })}
    />
  );
}

function DebugScreensRoute({
  navigation,
}: RootProps<'debugScreens'>): React.JSX.Element {
  const sampleSpend = {
    id: 1,
    amountPaise: 24000,
    bucketName: 'Spend',
    bucketKind: 'spend' as const,
    category: 'food',
    note: 'Masala dosa',
    spentOn: '2026-12-16',
    source: 'manual' as const,
    paymentMethod: 'upi' as const,
  };
  const sampleAfford = {
    verdict: 'ok' as const,
    spendLeftAfter: 1785000,
    dailyBefore: 106500,
    dailyAfter: 94000,
  };
  const sampleNewSpend = {
    amount: 24000,
    bucket: {
      name: 'Spend',
      kind: 'spend' as const,
    },
    category: 'food',
    note: 'Tea & snacks',
    paymentMethod: 'upi' as const,
  };
  const open = (id: string) => {
    switch (id) {
      case 'welcome':
      case 'signIn':
      case 'language':
      case 'font':
      case 'age':
      case 'occupation':
      case 'income':
      case 'fixed':
      case 'goal':
      case 'payer':
      case 'permissions':
      case 'settings':
      case 'alerts':
      case 'smsSettings':
      case 'floor':
      case 'ignoredRules':
      case 'widget':
      case 'appLock':
      case 'lockPreview':
      case 'backup':
      case 'privacyData':
      case 'deleteAccount':
      case 'support':
        navigation.navigate(id);
        return;
      case 'verifyEmail':
        navigation.navigate('signIn');
        return;
      case 'incomesList':
      case 'incomeEdit':
        navigation.navigate('setupIncome');
        return;
      case 'fixedList':
      case 'fixedEdit':
        navigation.navigate('setupFixed');
        return;
      case 'goalEdit':
        navigation.navigate('setupGoal');
        return;
      case 'ruleDetail':
        navigation.navigate('plan', {
          screen: 'ruleDetail',
          params: { key: 'r75' },
        });
        return;
      case 'setupReview':
        navigation.navigate('plan', {
          screen: 'planReady',
          params: {
            chosen: {
              name: '75 / 15 / 10',
              spend: { day: 106500, week: 745500, month: 2025000 },
              goals: [],
            },
          },
        });
        return;
      case 'changePlan':
        navigation.navigate('plan', {
          screen: 'changePlan',
          params: {
            choice: {
              rule: { id: 'r75' },
              name: '75 / 15 / 10',
              splitJson: JSON.stringify({ id: 'r75' }),
            },
          },
        });
        return;
      case 'transactionDetail':
        navigation.navigate('plan', {
          screen: 'transactionDetail',
          params: { spend: sampleSpend },
        });
        return;
      case 'expenseConfirm':
        navigation.navigate('plan', {
          screen: 'expenseConfirm',
          params: { spend: sampleNewSpend, preview: sampleAfford },
        });
        return;
      case 'affordResult':
        navigation.navigate('plan', {
          screen: 'affordResult',
          params: { pricePaise: 240000, afford: sampleAfford },
        });
        return;
      case 'goalDetail':
      case 'goalPreview':
      case 'addExpense':
      case 'receipts':
      case 'reportDetail':
      case 'ruleSetup':
      case 'home':
      case 'activity':
      case 'voiceEntry':
      case 'smsReview':
      case 'calendar':
      case 'bills':
      case 'streak':
      case 'planOverview':
      case 'rules':
      case 'custom':
      case 'zero':
      case 'changeTiming':
      case 'planHistory':
      case 'monthEnd':
      case 'goalsOverview':
      case 'goalCheck':
      case 'ask':
      case 'moreTools':
      case 'reports':
      case 'insights':
      case 'forecast':
      case 'subscriptions':
      case 'splitBills':
      case 'packs':
      case 'packDetail':
      case 'packBudget':
      case 'packPayments':
      case 'packVendors':
      case 'packContributions':
      case 'packChecklist':
      case 'packWhatIf':
      case 'pricing':
      case 'plusDetails':
      case 'scanPay':
      case 'scanCheck':
      case 'quickAsk':
        navigation.navigate('plan', { screen: id as never });
        return;
      default:
        Alert.alert('Screen', id);
    }
  };
  return <DebugScreens onOpen={open} onBack={navigation.goBack} />;
}

function AlertsRoute({ navigation }: RootProps<'alerts'>): React.JSX.Element {
  return <AlertsScreen onBack={navigation.goBack} onChanged={replanAlerts} />;
}

/** The phone's own settings for PayPlan, where a refused SMS permission is allowed. */
const openAppSettings = () => {
  Linking.openSettings().catch(() => {});
};

function SmsSetupRoute({
  navigation,
}: RootProps<'smsSetup'>): React.JSX.Element {
  return (
    <SmsSetupScreen
      onBack={navigation.goBack}
      onDone={navigation.goBack}
      onOpenPhoneSettings={openAppSettings}
    />
  );
}

function SmsSettingsRoute({
  navigation,
}: RootProps<'smsSettings'>): React.JSX.Element {
  // Returning from the SMS disclosure must refresh permission and enable the import card.
  const [revision, setRevision] = useState(0);
  useFocusEffect(
    useCallback(() => {
      setRevision(value => value + 1);
    }, []),
  );
  return (
    <SmsSettingsScreen
      key={revision}
      onBack={navigation.goBack}
      onTurnOn={() => navigation.push('smsSetup')}
      onReview={() => navigation.navigate('plan', { screen: 'smsReview' })}
      onOpenPhoneSettings={openAppSettings}
    />
  );
}

/** Back to Home after finishing a skipped step (FR-79). */
function backHome(navigation: NavigationProp<RootStackParamList>): void {
  navigation.navigate('plan', { screen: 'home' });
}

function SetupAgeRoute({
  navigation,
}: RootProps<'setupAge'>): React.JSX.Element {
  return (
    <AgeScreen
      onBack={navigation.goBack}
      onNext={() => navigation.push('setupOccupation')}
    />
  );
}

function SetupOccupationRoute({
  navigation,
}: RootProps<'setupOccupation'>): React.JSX.Element {
  return (
    <OccupationScreen
      finishing
      onBack={navigation.goBack}
      onNext={() => backHome(navigation)}
    />
  );
}

function SetupIncomeRoute({
  navigation,
}: RootProps<'setupIncome'>): React.JSX.Element {
  return (
    <IncomeScreen
      finishing
      onBack={navigation.goBack}
      onNext={navigation.goBack}
    />
  );
}

function SetupFixedRoute({
  navigation,
}: RootProps<'setupFixed'>): React.JSX.Element {
  return (
    <FixedCostsScreen
      finishing
      onBack={navigation.goBack}
      onNext={navigation.goBack}
    />
  );
}

function SetupGoalRoute({
  navigation,
}: RootProps<'setupGoal'>): React.JSX.Element {
  const done = () =>
    navigation.canGoBack() ? navigation.goBack() : backHome(navigation);
  return <GoalScreen finishing onBack={navigation.goBack} onNext={done} />;
}

/** Onboarding is done: save that, then show the rules. */
function useToRules(navigation: NavigationProp<RootStackParamList>) {
  const o = useOnboarding();
  return () => {
    o.setStep('done');
    navigation.navigate('plan', { screen: 'rules' });
  };
}

function GoalRoute({ navigation }: RootProps<'goal'>): React.JSX.Element {
  const o = useOnboarding();
  const toRules = useToRules(navigation);
  return (
    <GoalScreen
      onBack={navigation.goBack}
      onNext={() =>
        needsPayerStep(o.incomes, o.fixedCosts)
          ? navigation.push('payer')
          : toRules()
      }
    />
  );
}

function PayerRoute({ navigation }: RootProps<'payer'>): React.JSX.Element {
  const toRules = useToRules(navigation);
  return <PayerScreen onBack={navigation.goBack} onNext={toRules} />;
}

/** The plan screens share one PlanProvider: it stays mounted between them. */
function PlanRoutes(): React.JSX.Element {
  return (
    <PlanProvider>
      <Plan.Navigator screenOptions={{ headerShown: false }}>
        <Plan.Screen name="ruleSetup" component={RuleSetupRoute} />
        <Plan.Screen name="rules" component={RulesRoute} />
        <Plan.Screen name="ruleDetail" component={RuleDetailRoute} />
        <Plan.Screen name="custom" component={CustomRoute} />
        <Plan.Screen name="zero" component={ZeroRoute} />
        <Plan.Screen name="planReady" component={PlanReadyRoute} />
        <Plan.Screen name="changeTiming" component={ChangeTimingRoute} />
        <Plan.Screen name="changePlan" component={ChangePlanRoute} />
        <Plan.Screen name="planOverview" component={PlanOverviewRoute} />
        <Plan.Screen name="planHistory" component={PlanHistoryRoute} />
        <Plan.Screen name="monthEnd" component={MonthEndRoute} />
        <Plan.Screen name="smsReview" component={SmsReviewRoute} />
        <Plan.Screen name="ask" component={AskRoute} />
        <Plan.Screen name="affordResult" component={AffordResultRoute} />
        <Plan.Screen name="scanPay" component={ScanPayRoute} />
        <Plan.Screen name="scanCheck" component={ScanCheckRoute} />
        <Plan.Screen name="receipts" component={ReceiptsRoute} />
        <Plan.Screen name="insights" component={InsightsRoute} />
        <Plan.Screen name="forecast" component={ForecastRoute} />
        <Plan.Screen name="subscriptions" component={SubscriptionsRoute} />
        <Plan.Screen name="activity" component={ActivityRoute} />
        <Plan.Screen
          name="transactionDetail"
          component={TransactionDetailRoute}
        />
        <Plan.Screen name="addExpense" component={AddExpenseRoute} />
        <Plan.Screen name="voiceEntry" component={VoiceEntryRoute} />
        <Plan.Screen name="expenseConfirm" component={ExpenseConfirmRoute} />
        <Plan.Screen name="calendar" component={CalendarRoute} />
        <Plan.Screen name="bills" component={BillsRoute} />
        <Plan.Screen name="streak" component={StreakRoute} />
        <Plan.Screen name="goalsOverview" component={GoalsOverviewRoute} />
        <Plan.Screen name="goalDetail" component={GoalDetailRoute} />
        <Plan.Screen name="goalCheck" component={GoalCheckRoute} />
        <Plan.Screen name="goalPreview" component={GoalPreviewRoute} />
        <Plan.Screen name="moreTools" component={MoreToolsRoute} />
        <Plan.Screen name="reports" component={ReportsRoute} />
        <Plan.Screen name="reportDetail" component={ReportDetailRoute} />
        <Plan.Screen name="splitBills" component={SplitBillsRoute} />
        <Plan.Screen name="packs" component={PacksRoute} />
        <Plan.Screen name="packDetail" component={PackDetailRoute} />
        <Plan.Screen name="packBudget" component={PackBudgetRoute} />
        <Plan.Screen name="packPayments" component={PackPaymentsRoute} />
        <Plan.Screen name="packVendors" component={PackVendorsRoute} />
        <Plan.Screen
          name="packContributions"
          component={PackContributionsRoute}
        />
        <Plan.Screen name="packChecklist" component={PackChecklistRoute} />
        <Plan.Screen name="packWhatIf" component={PackWhatIfRoute} />
        <Plan.Screen name="pricing" component={PricingRoute} />
        <Plan.Screen name="plusDetails" component={PlusDetailsRoute} />
        <Plan.Screen name="quickAsk" component={QuickAskRoute} />
        <Plan.Screen name="home" component={HomeRoute} />
      </Plan.Navigator>
    </PlanProvider>
  );
}

function useMintNav(
  navigation: PlanProps<keyof PlanStackParamList>['navigation'],
) {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  return {
    onNotifications: parent ? () => parent.navigate('alerts') : undefined,
    onMore: () => navigation.navigate('moreTools'),
    onNavHome: () => navigation.navigate('home'),
    onNavPlan: () => navigation.navigate('planOverview'),
    onNavAsk: () => navigation.navigate('ask'),
    onNavGoals: () => navigation.navigate('goalsOverview'),
  };
}

function RuleSetupRoute({
  navigation,
}: PlanProps<'ruleSetup'>): React.JSX.Element {
  return (
    <RuleSetupScreen
      onChosen={useChosen(navigation)}
      onCompareAll={() => navigation.push('rules')}
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
    />
  );
}

function ActivityRoute({
  navigation,
}: PlanProps<'activity'>): React.JSX.Element {
  const sms = useSmsHome();
  const nav = useMintNav(navigation);
  return (
    <ActivityScreen
      smsPending={sms.pending}
      onAddExpense={() => navigation.push('addExpense', {})}
      onSmsReview={() => navigation.push('smsReview')}
      onOpenSpend={spend => navigation.push('transactionDetail', { spend })}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function TransactionDetailRoute({
  navigation,
  route,
}: PlanProps<'transactionDetail'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  const sp = route.params.spend;
  return (
    <TransactionDetailScreen
      spend={sp}
      onAttachReceipt={spend =>
        navigation.push('receipts', {
          spendId: spend.id,
          prefillTitle: spend.note ?? spend.category ?? spend.bucketName,
          prefillAmountPaise: spend.amountPaise,
          prefillCategory: spend.category,
        })
      }
      onRemoved={navigation.goBack}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function AddExpenseRoute({
  navigation,
  route,
}: PlanProps<'addExpense'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  const p = route.params ?? {};
  return (
    <AddExpenseScreen
      initialAmountPaise={p.initialAmountPaise}
      initialNote={p.initialNote}
      initialCategory={p.initialCategory}
      initialMethod={p.initialMethod}
      onReview={(spend, preview) =>
        navigation.push('expenseConfirm', { spend, preview })
      }
      onVoice={() => navigation.push('voiceEntry')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function VoiceEntryRoute({
  navigation,
}: PlanProps<'voiceEntry'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <VoiceEntryScreen
      onParsed={(spend, preview) =>
        navigation.push('expenseConfirm', { spend, preview })
      }
      onEditDraft={draft =>
        navigation.push('addExpense', {
          initialAmountPaise: draft.amountPaise,
          initialNote: draft.note,
          initialCategory: draft.category,
          initialMethod: draft.paymentMethod,
        })
      }
      onManual={() => navigation.push('addExpense', {})}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function ExpenseConfirmRoute({
  navigation,
  route,
}: PlanProps<'expenseConfirm'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <ExpenseConfirmScreen
      spend={route.params.spend}
      preview={route.params.preview}
      onEdit={navigation.goBack}
      onSaved={() => navigation.navigate('home')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function CalendarRoute({
  navigation,
}: PlanProps<'calendar'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <CalendarScreen
      onBills={() => navigation.push('bills')}
      onAlerts={parent ? () => parent.navigate('alerts') : undefined}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function BillsRoute({ navigation }: PlanProps<'bills'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <BillsScreen
      onAddCost={() => parent?.navigate('setupFixed')}
      onAlerts={() => parent?.navigate('alerts')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function StreakRoute({ navigation }: PlanProps<'streak'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return <StreakScreen onBack={navigation.goBack} {...nav} />;
}

function PlanOverviewRoute({
  navigation,
}: PlanProps<'planOverview'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <PlanOverviewScreen
      onChangePlan={() => navigation.push('rules')}
      onChangeTiming={() => navigation.push('changeTiming')}
      onManageInputs={() => parent?.navigate('setupIncome')}
      onRules={() => navigation.push('rules')}
      onHistory={() => navigation.push('planHistory')}
      onMonthEnd={() => navigation.push('monthEnd')}
      onScanPay={() => navigation.navigate('scanPay')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function ChangeTimingRoute({
  navigation,
}: PlanProps<'changeTiming'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <ChangeTimingScreen
      onChooseRule={() => navigation.push('rules')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function PlanHistoryRoute({
  navigation,
}: PlanProps<'planHistory'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PlanHistoryScreen
      onChangePlan={() => navigation.push('rules')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function GoalsOverviewRoute({
  navigation,
}: PlanProps<'goalsOverview'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <GoalsOverviewScreen
      onOpenGoal={goalId => navigation.push('goalDetail', { goalId })}
      onCheckDate={() => navigation.push('goalCheck')}
      onAddGoal={() => parent?.navigate('setupGoal')}
      onScanPay={() => navigation.navigate('scanPay')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function GoalDetailRoute({
  navigation,
  route,
}: PlanProps<'goalDetail'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <GoalDetailScreen
      goalId={route.params?.goalId}
      onCheckDate={() => navigation.push('goalCheck')}
      onEditGoal={() => parent?.navigate('setupGoal')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function GoalCheckRoute({
  navigation,
}: PlanProps<'goalCheck'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <GoalCheckScreen
      onPreview={check => navigation.push('goalPreview', { check })}
      onEditGoal={() => parent?.navigate('setupGoal')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function GoalPreviewRoute({
  navigation,
  route,
}: PlanProps<'goalPreview'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <GoalPreviewScreen
      check={route.params?.check}
      onApplyRule={(rule, name) =>
        navigation.push('changePlan', {
          choice: { rule, name, splitJson: JSON.stringify(rule) },
        })
      }
      onEditCustom={shares => navigation.push('custom', { shares })}
      onEditGoal={() => parent?.navigate('setupGoal')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function AffordResultRoute({
  navigation,
  route,
}: PlanProps<'affordResult'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <AffordResultScreen
      pricePaise={route.params.pricePaise}
      afford={route.params.afford}
      onAskAnother={() => navigation.navigate('ask')}
      onBackHome={() => navigation.navigate('home')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function MoreToolsRoute({
  navigation,
}: PlanProps<'moreTools'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const nav = useMintNav(navigation);
  return (
    <MoreToolsScreen
      onActivity={() => navigation.push('activity')}
      onCalendar={() => navigation.push('calendar')}
      onStreak={() => navigation.push('streak')}
      onReports={() => navigation.push('reports')}
      onPacks={() => navigation.push('packs')}
      onInsights={() => navigation.push('insights')}
      onForecast={() => navigation.push('forecast')}
      onSubscriptions={() => navigation.push('subscriptions')}
      onSplitBills={() => navigation.push('splitBills')}
      onReceipts={() => navigation.push('receipts')}
      onScanPay={() => navigation.push('scanPay')}
      onQuickAsk={() => navigation.push('quickAsk')}
      onPricing={() => navigation.push('pricing')}
      onSettings={() => parent?.navigate('settings')}
      onSupport={() => parent?.navigate('support')}
      onDebugScreens={
        __DEV__ ? () => parent?.navigate('debugScreens') : undefined
      }
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function ReportsRoute({ navigation }: PlanProps<'reports'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <ReportsScreen
      onOpenReport={monthLabel =>
        navigation.push('reportDetail', { monthLabel })
      }
      onMonthEnd={() => navigation.push('monthEnd')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function ReportDetailRoute({
  navigation,
  route,
}: PlanProps<'reportDetail'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <ReportDetailScreen
      monthLabel={route.params?.monthLabel}
      onMonthEnd={() => navigation.push('monthEnd')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function useInsightsPlanContext(
  plan: ReturnType<typeof usePlan>,
  home: ReturnType<typeof useHome>,
) {
  const {
    loading: planLoading,
    math: planMath,
    history: planHistory,
    current: planCurrent,
    base: planBase,
    error: planError,
    costs: planCosts,
    today: planToday,
  } = plan;
  const {
    loading: homeLoading,
    cycle: homeCycle,
    expectedSalary,
    accounting,
    goalSchedule,
    goalsPerMonth,
    usualGoalsPerMonth,
    spendMonth,
  } = home;

  return useMemo(() => {
    const monthlyIncome = homeCycle?.waitingForRest
      ? expectedSalary
      : homeCycle?.actualIncomePaise ?? planBase?.income ?? expectedSalary;
    const activeGoalsPool =
      firstMonthPoolForCycle(accounting, goalSchedule) ?? goalsPerMonth;
    const futureGoalsPerMonth = usualGoalsPerMonth;
    return {
      monthlyIncome,
      goalsPerMonth: activeGoalsPool,
      futureGoalsPerMonth,
      goalSchedule: goalSchedule?.schedule,
      spendBudget: spendMonth,
      ready: !planLoading && !homeLoading,
      cycleContext: {
        math: planMath,
        expectedIncome: expectedSalary,
        history: planHistory,
        fallbackPlan: planCurrent,
        baseToPlan: planBase?.toPlan ?? null,
        baseMonthlyFixed: planBase?.monthlyFixed ?? null,
        baseShortfall:
          planError?.kind === 'shortfall' ? planError.shortfall : 0,
        costs: planCosts,
        today: planToday,
      },
    };
  }, [
    planLoading,
    planMath,
    planHistory,
    planCurrent,
    planBase,
    planError,
    planCosts,
    planToday,
    homeLoading,
    homeCycle,
    expectedSalary,
    accounting,
    goalSchedule,
    goalsPerMonth,
    usualGoalsPerMonth,
    spendMonth,
  ]);
}

function ForecastRoute({
  navigation,
}: PlanProps<'forecast'>): React.JSX.Element {
  const plan = usePlan();
  const home = useHome();
  const planContext = useInsightsPlanContext(plan, home);
  const nav = useMintNav(navigation);
  return (
    <ForecastScreen
      planContext={planContext}
      onCalendar={() => navigation.push('calendar')}
      onPricing={() => navigation.push('pricing')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function SubscriptionsRoute({
  navigation,
}: PlanProps<'subscriptions'>): React.JSX.Element {
  const plan = usePlan();
  const home = useHome();
  const planContext = useInsightsPlanContext(plan, home);
  const nav = useMintNav(navigation);
  return (
    <SubscriptionsScreen
      planContext={planContext}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function ScanCheckRoute({
  navigation,
}: PlanProps<'scanCheck'>): React.JSX.Element {
  const home = useHome();
  const nav = useMintNav(navigation);
  return (
    <ScanCheckScreen
      spendLeft={home.spendLeft}
      fundedCapPaise={
        home.accounting?.binding === 'funded'
          ? home.accounting.fundedCapacity
          : null
      }
      onOpenScanner={() => navigation.push('scanPay')}
      onBack={navigation.goBack}
      {...nav}
    />
  );
}

function SplitBillsRoute({
  navigation,
}: PlanProps<'splitBills'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <SplitBillsScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PacksRoute({ navigation }: PlanProps<'packs'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PacksScreen
      onOpenWedding={() => navigation.push('packDetail')}
      onComparePlus={() => navigation.push('plusDetails')}
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackDetailRoute({
  navigation,
}: PlanProps<'packDetail'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackDetailScreen
      onBudget={() => navigation.push('packBudget')}
      onPayments={() => navigation.push('packPayments')}
      onVendors={() => navigation.push('packVendors')}
      onContributions={() => navigation.push('packContributions')}
      onChecklist={() => navigation.push('packChecklist')}
      onWhatIf={() => navigation.push('packWhatIf')}
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackBudgetRoute({
  navigation,
}: PlanProps<'packBudget'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackBudgetScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackPaymentsRoute({
  navigation,
}: PlanProps<'packPayments'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackPaymentsScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackVendorsRoute({
  navigation,
}: PlanProps<'packVendors'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackVendorsScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackContributionsRoute({
  navigation,
}: PlanProps<'packContributions'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackContributionsScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackChecklistRoute({
  navigation,
}: PlanProps<'packChecklist'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackChecklistScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PackWhatIfRoute({
  navigation,
}: PlanProps<'packWhatIf'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PackWhatIfScreen
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PricingRoute({ navigation }: PlanProps<'pricing'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PricingScreen
      onBrowsePacks={() => navigation.push('packs')}
      onPlusDetails={() => navigation.push('plusDetails')}
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function PlusDetailsRoute({
  navigation,
}: PlanProps<'plusDetails'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <PlusDetailsScreen
      onBrowsePacks={() => navigation.push('packs')}
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

function QuickAskRoute({
  navigation,
}: PlanProps<'quickAsk'>): React.JSX.Element {
  const nav = useMintNav(navigation);
  return (
    <QuickAskScreen
      onOpenAsk={() => navigation.navigate('ask')}
      onBack={navigation.goBack}
      onNotifications={nav.onNotifications}
      onMore={nav.onMore}
    />
  );
}

/** A chosen plan replaces everything before it: back does not undo it. */
function useChosen(
  navigation: PlanProps<keyof PlanStackParamList>['navigation'],
) {
  return (chosen: ChosenPlan) =>
    navigation.getParent()?.reset({
      index: 0,
      routes: [
        {
          name: 'plan',
          state: {
            index: 0,
            routes: [{ name: 'planReady', params: { chosen } }],
          },
        },
      ],
    });
}

function RulesRoute({ navigation }: PlanProps<'rules'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  return (
    <RuleListScreen
      onOpen={key => navigation.push('ruleDetail', { key })}
      onCustom={() => navigation.push('custom')}
      onZero={() => navigation.push('zero')}
      onBack={navigation.canGoBack() ? navigation.goBack : undefined}
      onEditIncome={parent ? () => parent.navigate('setupIncome') : undefined}
      onEditFixedCosts={
        parent ? () => parent.navigate('setupFixed') : undefined
      }
    />
  );
}

function RuleDetailRoute({
  navigation,
  route,
}: PlanProps<'ruleDetail'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  return (
    <RuleDetailScreen
      optionKey={route.params.key}
      onBack={navigation.goBack}
      onChosen={useChosen(navigation)}
      onChange={choice => navigation.push('changePlan', { choice })}
      onCustom={shares =>
        shares
          ? navigation.push('custom', { shares })
          : navigation.push('custom')
      }
      onEditGoal={parent ? () => parent.navigate('setupGoal') : undefined}
    />
  );
}

function CustomRoute({
  navigation,
  route,
}: PlanProps<'custom'>): React.JSX.Element {
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  return (
    <CustomSplitScreen
      initialShares={route.params?.shares}
      onBack={navigation.goBack}
      onChosen={useChosen(navigation)}
      onChange={choice => navigation.push('changePlan', { choice })}
      onEditGoal={parent ? () => parent.navigate('setupGoal') : undefined}
    />
  );
}

function ZeroRoute({ navigation }: PlanProps<'zero'>): React.JSX.Element {
  return (
    <ZeroBasedScreen
      onBack={navigation.goBack}
      onChosen={useChosen(navigation)}
      onChange={choice => navigation.push('changePlan', { choice })}
    />
  );
}

function PlanReadyRoute({
  navigation,
  route,
}: PlanProps<'planReady'>): React.JSX.Element {
  return (
    <PlanReadyScreen
      chosen={route.params.chosen}
      onHome={() => navigation.reset({ index: 0, routes: [{ name: 'home' }] })}
    />
  );
}

/** After a change is saved, Home shows the plan as it now stands. */
function ChangePlanRoute({
  navigation,
  route,
}: PlanProps<'changePlan'>): React.JSX.Element {
  return (
    <ChangePlanScreen
      choice={route.params.choice}
      onBack={navigation.goBack}
      onDone={() => navigation.reset({ index: 0, routes: [{ name: 'home' }] })}
    />
  );
}

function MonthEndRoute({
  navigation,
}: PlanProps<'monthEnd'>): React.JSX.Element {
  return (
    <MonthEndScreen
      onBack={navigation.goBack}
      onDone={() => navigation.reset({ index: 0, routes: [{ name: 'home' }] })}
    />
  );
}

function AskRoute({ navigation }: PlanProps<'ask'>): React.JSX.Element {
  return (
    <AskScreen
      onBack={navigation.goBack}
      onChangePlan={() => navigation.push('rules')}
    />
  );
}

function DataUnavailable({
  onRetry,
}: {
  onRetry: () => void;
}): React.JSX.Element {
  const s = useStrings();
  return (
    <Screen
      testID="data-unavailable"
      title={s.dataUnavailable.title}
      footer={
        <Button
          testID="retry"
          label={s.dataUnavailable.retry}
          onPress={onRetry}
        />
      }
    >
      <AppText variant="bodyLarge">{s.dataUnavailable.body}</AppText>
    </Screen>
  );
}

/** The review list gets the plan's buckets and incomes from Home's own figures. */
function SmsReviewRoute({
  navigation,
}: PlanProps<'smsReview'>): React.JSX.Element {
  const plan = usePlan();
  const home = useHome();
  const parent = navigation.getParent<NavigationProp<RootStackParamList>>();
  const [salaryPrompt, setSalaryPrompt] = useState<{
    amountPaise: number;
    clear: () => void;
  } | null>(null);
  return (
    <>
      <SmsReviewScreen
        buckets={home.buckets.map(b => ({ name: b.name, kind: b.kind }))}
        incomes={plan.incomes.map(i => ({
          id: i.id,
          name: i.name,
          salary: i.type === 'salary' && i.frequency === 'monthly',
        }))}
        salaryDue={home.salary !== 'none'}
        onStartMonth={home.startMonth}
        onConfirmSalary={(amountPaise, clear) =>
          setSalaryPrompt({ amountPaise, clear })
        }
        onBack={navigation.goBack}
      />
      <SalaryConfirmSheet
        visible={salaryPrompt !== null}
        expectedSalary={home.expectedSalary}
        initialAmountPaise={salaryPrompt?.amountPaise ?? home.expectedSalary}
        canWaitForRest={true}
        allowUseSavings={true}
        preview={(actual, bonus) =>
          home.previewCycleIncome(actual, bonus, true)
        }
        onApply={async opts => {
          const ok = await home.startMonth(opts);
          if (ok) {
            salaryPrompt?.clear();
          }
          return ok;
        }}
        onClose={() => setSalaryPrompt(null)}
        onEditFixedCosts={
          parent ? () => parent.navigate('setupFixed') : undefined
        }
        onEditIncome={parent ? () => parent.navigate('setupIncome') : undefined}
      />
    </>
  );
}

/** Scan & Pay gets the buckets, Spend left and the afford check from Home's own figures. */
function ScanPayRoute({ navigation }: PlanProps<'scanPay'>): React.JSX.Element {
  const home = useHome();
  return (
    <ScanPayScreen
      buckets={home.buckets.map(b => ({ name: b.name, kind: b.kind }))}
      spendLeft={home.spendLeft}
      fundedCapPaise={
        home.accounting?.binding === 'funded'
          ? home.accounting.fundedCapacity
          : null
      }
      check={home.check}
      onBack={navigation.goBack}
    />
  );
}

function ReceiptsRoute({
  navigation,
  route,
}: PlanProps<'receipts'>): React.JSX.Element {
  const p = route.params;
  return (
    <ReceiptsScreen
      onBack={navigation.goBack}
      spendId={p?.spendId}
      prefillTitle={p?.prefillTitle}
      prefillAmountPaise={p?.prefillAmountPaise}
      prefillCategory={p?.prefillCategory}
    />
  );
}

function InsightsRoute({
  navigation,
}: PlanProps<'insights'>): React.JSX.Element {
  const plan = usePlan();
  const home = useHome();
  const planContext = useInsightsPlanContext(plan, home);
  return (
    <InsightsScreen onBack={navigation.goBack} planContext={planContext} />
  );
}

function HomeRoute({ navigation }: PlanProps<'home'>): React.JSX.Element {
  const updates = useUpdates();
  const setup = useFinishSetup();
  const sms = useSmsHome();
  const { math, today } = usePlan();
  // Money alerts follow Home's figures (FR-42 to FR-44).
  const syncAlerts = useAlertsSync(math);
  const { locked } = React.useContext(AppData);
  const { home: labels } = useStrings();
  const onState = useCallback(
    (home: HomeState) => {
      syncAlerts(home);
      const ready =
        !home.failed &&
        !!home.rule &&
        !!home.cycle &&
        !home.loading &&
        today.toDateString() === new Date().toDateString();
      syncHomeWidget(
        locked,
        ready,
        labels.safeToday,
        formatRupees(home.daily),
        labels.daysLeft(home.daysLeft),
      );
    },
    [syncAlerts, locked, labels, today],
  );
  // Spends may have changed on another screen (bank SMS answers).
  const [refresh, setRefresh] = useState(0);
  useFocusEffect(useCallback(() => setRefresh(r => r + 1), []));
  return (
    <HomeScreen
      updates={updates}
      refresh={refresh}
      onState={onState}
      sms={{
        ...sms,
        onOpen: () => navigation.push('smsReview'),
        onSetUp: () => navigation.navigate('smsSetup'),
      }}
      onSettings={() => navigation.navigate('settings')}
      onChangePlan={() => navigation.push('rules')}
      onChangeTo={choice => navigation.push('changePlan', { choice })}
      onCustom={shares =>
        shares
          ? navigation.push('custom', { shares })
          : navigation.push('custom')
      }
      onEditGoal={() => navigation.navigate('setupGoal')}
      onEditIncome={() => navigation.navigate('setupIncome')}
      onEditFixedCosts={() => navigation.navigate('setupFixed')}
      onReview={() => navigation.push('monthEnd')}
      onAsk={() => navigation.push('ask')}
      onScanPay={() => navigation.push('scanPay')}
      onReceipts={opts => navigation.push('receipts', opts)}
      onInsights={() => navigation.push('insights')}
      onNotifications={() => navigation.navigate('alerts')}
      onMore={() => navigation.push('moreTools')}
      onActivity={() => navigation.push('activity')}
      onOpenSpend={spend => navigation.push('transactionDetail', { spend })}
      onCalendar={() => navigation.push('calendar')}
      onBills={() => navigation.push('bills')}
      onStreak={() => navigation.push('streak')}
      onNavPlan={() => navigation.push('planOverview')}
      onNavGoals={() => navigation.push('goalsOverview')}
      setup={setup}
      onFinish={item =>
        navigation.navigate(item === 'about_you' ? 'setupAge' : 'setupGoal')
      }
    />
  );
}

function Message({ text }: { text: string }): React.JSX.Element {
  const colors = useColors();
  return (
    <View style={[styles.center, { backgroundColor: colors.background }]}>
      <AppText variant="bodyLarge" style={styles.text}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  text: { textAlign: 'center' },
});

export default AppRoot;
