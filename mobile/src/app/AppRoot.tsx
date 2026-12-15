import {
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
import { Linking, StatusBar, StyleSheet, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, EngineContractMismatch } from '../core/engine';
import { onStoreChanged, store, StoreError } from '../core/store';
import { OtpScreen } from '../features/auth/screens/OtpScreen';
import { SignInScreen } from '../features/auth/screens/SignInScreen';
import { useAppLock } from '../features/lock';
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
import type { ChosenPlan } from '../features/plan/components/ChooseRule';
import { SalaryConfirmSheet } from '../features/plan/components/SalaryConfirmSheet';
import { useFinishSetup } from '../features/plan/hooks/useFinishSetup';
import { PlanProvider } from '../features/plan/hooks/usePlan';
import { ChangePlanScreen } from '../features/plan/screens/ChangePlanScreen';
import { CustomSplitScreen } from '../features/plan/screens/CustomSplitScreen';
import { HomeScreen } from '../features/plan/screens/HomeScreen';
import { AskScreen } from '../features/plan/screens/AskScreen';
import { MonthEndScreen } from '../features/plan/screens/MonthEndScreen';
import { PlanReadyScreen } from '../features/plan/screens/PlanReadyScreen';
import { RuleDetailScreen } from '../features/plan/screens/RuleDetailScreen';
import { RuleListScreen } from '../features/plan/screens/RuleListScreen';
import { ZeroBasedScreen } from '../features/plan/screens/ZeroBasedScreen';
import { ScanPayScreen } from '../features/scanpay/screens/ScanPayScreen';
import { InsightsScreen } from '../features/insights/screens/InsightsScreen';
import { ReceiptsScreen } from '../features/receipts/screens/ReceiptsScreen';
import { SettingsScreen } from '../features/settings/screens/SettingsScreen';
import { AlertsScreen } from '../features/alerts/screens/AlertsScreen';
import { SmsReviewScreen } from '../features/sms/screens/SmsReviewScreen';
import { SmsSettingsScreen } from '../features/sms/screens/SmsSettingsScreen';
import { SmsSetupScreen } from '../features/sms/screens/SmsSetupScreen';
import { useHome } from '../features/plan/hooks/useHome';
import { usePlan } from '../features/plan/hooks/usePlan';
import { I18nProvider, en, useStrings, type Language } from '../i18n';
import {
  AppText,
  Button,
  FontProvider,
  Screen,
  asFont,
  useColors,
  type FontChoice,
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

/** Pause on the OTP "Verified" tick before moving on. */
const VERIFIED_PAUSE_MS = 600;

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
  const [appLockEnabled, setAppLockEnabled] = useState(false);

  const load = useCallback(() => {
    setBoot('loading');
    loadBoot()
      .then(next => {
        setLanguage(next.language);
        setFont(next.font);
        setAppLockEnabled(next.appLockEnabled);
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

  // The lock setting can change from Settings; follow it.
  useEffect(
    () =>
      onStoreChanged(area => {
        if (area === 'profile') {
          store
            .profile()
            .then(p => setAppLockEnabled(p?.appLockEnabled ?? false))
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
      {/* The app is light only (ui/theme), so the status bar icons stay dark. */}
      <StatusBar barStyle="dark-content" />
      <I18nProvider language={language}>
        <FontProvider font={font}>
          {!engineOk ? (
            <Message text={en.engineFailed} />
          ) : boot === 'loading' ? (
            <Message text="" />
          ) : boot === 'unavailable' ? (
            <DataUnavailable onRetry={load} />
          ) : (
            <Locked enabled={appLockEnabled}>
              <OnboardingProvider>
                <LanguageSetter.Provider value={setLanguage}>
                  <FontSetter.Provider value={setFont}>
                    <NavigationContainer
                      ref={navigationRef}
                      initialState={navigationState(boot.stack)}
                    >
                      <Root.Navigator screenOptions={{ headerShown: false }}>
                        <Root.Screen name="signIn" component={SignInRoute} />
                        <Root.Screen name="otp" component={OtpRoute} />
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
                        <Root.Screen name="plan" component={PlanRoutes} />
                        <Root.Screen
                          name="settings"
                          component={SettingsRoute}
                        />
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
                  </FontSetter.Provider>
                </LanguageSetter.Provider>
              </OnboardingProvider>
            </Locked>
          )}
        </FontProvider>
      </I18nProvider>
    </SafeAreaProvider>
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
        importantForAccessibility={gated ? 'no-hide-descendants' : 'auto'}
      >
        {children}
      </View>
      {gated ? (
        <View style={StyleSheet.absoluteFill}>
          <LockScreen onUnlock={ask} />
        </View>
      ) : null}
    </View>
  );
}

const LanguageSetter = React.createContext<(l: Language) => void>(() => {});
const FontSetter = React.createContext<(f: FontChoice) => void>(() => {});

/** Starts over at the language screen: nothing to go back to. */
function resetTo(
  navigation: NavigationProp<RootStackParamList>,
  name: 'language',
): void {
  navigation.reset({ index: 0, routes: [{ name }] });
}

function SignInRoute({ navigation }: RootProps<'signIn'>): React.JSX.Element {
  const toLanguage = () => resetTo(navigation, 'language');
  return (
    <SignInScreen
      onSignedIn={toLanguage}
      onSkip={toLanguage}
      onCodeSent={(phone, request) =>
        navigation.push('otp', { phone, request })
      }
    />
  );
}

function OtpRoute({ navigation, route }: RootProps<'otp'>): React.JSX.Element {
  return (
    <OtpScreen
      phone={route.params.phone}
      request={route.params.request}
      onVerified={() =>
        setTimeout(() => resetTo(navigation, 'language'), VERIFIED_PAUSE_MS)
      }
      onChangeNumber={navigation.goBack}
    />
  );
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
  return (
    <SettingsScreen
      onLanguage={setLanguage}
      onFont={setFont}
      onBack={navigation.goBack}
      onIncomes={() => navigation.push('setupIncome')}
      onFixedCosts={() => navigation.push('setupFixed')}
      onGoals={() => navigation.push('setupGoal')}
      onSms={() => navigation.push('smsSettings')}
      onAlerts={() => navigation.push('alerts')}
    />
  );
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
  return (
    <SmsSettingsScreen
      onBack={navigation.goBack}
      onTurnOn={() => navigation.push('smsSetup')}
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
        <Plan.Screen name="rules" component={RulesRoute} />
        <Plan.Screen name="ruleDetail" component={RuleDetailRoute} />
        <Plan.Screen name="custom" component={CustomRoute} />
        <Plan.Screen name="zero" component={ZeroRoute} />
        <Plan.Screen name="planReady" component={PlanReadyRoute} />
        <Plan.Screen name="changePlan" component={ChangePlanRoute} />
        <Plan.Screen name="monthEnd" component={MonthEndRoute} />
        <Plan.Screen name="smsReview" component={SmsReviewRoute} />
        <Plan.Screen name="ask" component={AskRoute} />
        <Plan.Screen name="scanPay" component={ScanPayRoute} />
        <Plan.Screen name="insights" component={InsightsRoute} />
        <Plan.Screen name="receipts" component={ReceiptsRoute} />
        <Plan.Screen name="home" component={HomeRoute} />
      </Plan.Navigator>
    </PlanProvider>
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
      check={home.check}
      onBack={navigation.goBack}
    />
  );
}

function InsightsRoute({
  navigation,
}: PlanProps<'insights'>): React.JSX.Element {
  const plan = usePlan();
  const home = useHome();
  return (
    <InsightsScreen
      onBack={navigation.goBack}
      planContext={{
        monthlyIncome: plan.base?.income ?? 0,
        goalsPerMonth: home.goalsPerMonth,
        spendBudget: home.spendMonth,
      }}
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

function HomeRoute({ navigation }: PlanProps<'home'>): React.JSX.Element {
  const setup = useFinishSetup();
  const sms = useSmsHome();
  const { math } = usePlan();
  // Money alerts follow Home's figures (FR-42 to FR-44).
  const onState = useAlertsSync(math);
  // Spends may have changed on another screen (bank SMS answers).
  const [refresh, setRefresh] = useState(0);
  useFocusEffect(useCallback(() => setRefresh(r => r + 1), []));
  return (
    <HomeScreen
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
      onInsights={() => navigation.push('insights')}
      onReceipts={opts => navigation.push('receipts', opts)}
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
