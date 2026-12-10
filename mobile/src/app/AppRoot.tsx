import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BackHandler,
  StatusBar,
  StyleSheet,
  View,
  useColorScheme,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { engine, EngineContractMismatch } from '../core/engine';
import { store, StoreError } from '../core/store';
import { OtpScreen } from '../features/auth/screens/OtpScreen';
import { SignInScreen } from '../features/auth/screens/SignInScreen';
import {
  OnboardingProvider,
  needsPayerStep,
  useOnboarding,
} from '../features/onboarding/hooks/useOnboarding';
import { AgeScreen } from '../features/onboarding/screens/AgeScreen';
import { FixedCostsScreen } from '../features/onboarding/screens/FixedCostsScreen';
import { GoalScreen } from '../features/onboarding/screens/GoalScreen';
import { IncomeScreen } from '../features/onboarding/screens/IncomeScreen';
import { LanguageScreen } from '../features/onboarding/screens/LanguageScreen';
import { OccupationScreen } from '../features/onboarding/screens/OccupationScreen';
import { PayerScreen } from '../features/onboarding/screens/PayerScreen';
import { PlanProvider } from '../features/plan/hooks/usePlan';
import { CustomSplitScreen } from '../features/plan/screens/CustomSplitScreen';
import { HomeScreen } from '../features/plan/screens/HomeScreen';
import { PlanReadyScreen } from '../features/plan/screens/PlanReadyScreen';
import { RuleDetailScreen } from '../features/plan/screens/RuleDetailScreen';
import { RuleListScreen } from '../features/plan/screens/RuleListScreen';
import { ZeroBasedScreen } from '../features/plan/screens/ZeroBasedScreen';
import { I18nProvider, en, type Language } from '../i18n';
import { AppText, useColors } from '../ui';
import type { ChosenPlan } from '../features/plan/components/ChooseRule';
import { resumeStack, type PlanRoute, type Route } from './routes';

/** Pause on the OTP "Verified" tick before moving on. */
const VERIFIED_PAUSE_MS = 600;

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
  const [language, setLanguage] = useState<Language>('en');
  const [stack, setStack] = useState<Route[] | null>(null);

  useEffect(() => {
    store
      .profile()
      .then(async profile => {
        if (profile) {
          setLanguage(profile.language);
        }
        const step = profile ? profile.onboardingStep : null;
        const hasPlan =
          step === 'done' &&
          (await store.currentPlan(await store.planId())) !== null;
        setStack(resumeStack(step, hasPlan));
      })
      .catch(e => {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        setStack([{ name: 'signIn' }]);
      });
  }, []);

  const scheme = useColorScheme();
  return (
    <SafeAreaProvider>
      <StatusBar
        barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'}
      />
      <I18nProvider language={language}>
        {!engineOk ? (
          <Message text={en.engineFailed} />
        ) : stack === null ? (
          <Message text="" />
        ) : (
          <OnboardingProvider>
            <Navigator
              stack={stack}
              setStack={setStack}
              onLanguage={setLanguage}
            />
          </OnboardingProvider>
        )}
      </I18nProvider>
    </SafeAreaProvider>
  );
}

function Navigator({
  stack,
  setStack,
  onLanguage,
}: {
  stack: Route[];
  setStack: React.Dispatch<React.SetStateAction<Route[] | null>>;
  onLanguage: (l: Language) => void;
}): React.JSX.Element {
  const o = useOnboarding();
  const push = useCallback(
    (r: Route) => setStack(s => [...(s ?? []), r]),
    [setStack],
  );
  const replace = useCallback((r: Route) => setStack([r]), [setStack]);
  const back = useCallback(
    () => setStack(s => (s && s.length > 1 ? s.slice(0, -1) : s)),
    [setStack],
  );

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (stack.length > 1) {
        back();
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [stack.length, back]);

  const route = stack[stack.length - 1];
  const toLanguage = () => replace({ name: 'language' });
  const toRules = () => {
    o.setStep('done');
    push({ name: 'rules' });
  };

  switch (route.name) {
    case 'signIn':
      return (
        <SignInScreen
          onSignedIn={toLanguage}
          onSkip={toLanguage}
          onCodeSent={(phone, request) => push({ name: 'otp', phone, request })}
        />
      );
    case 'otp':
      return (
        <OtpScreen
          phone={route.phone}
          request={route.request}
          onVerified={() => setTimeout(toLanguage, VERIFIED_PAUSE_MS)}
          onChangeNumber={back}
        />
      );
    case 'language':
      return (
        <LanguageScreen
          onLanguage={onLanguage}
          onDone={() => push({ name: 'age' })}
        />
      );
    case 'age':
      return (
        <AgeScreen onBack={back} onNext={() => push({ name: 'occupation' })} />
      );
    case 'occupation':
      return (
        <OccupationScreen
          onBack={back}
          onNext={() => push({ name: 'income' })}
        />
      );
    case 'income':
      return (
        <IncomeScreen onBack={back} onNext={() => push({ name: 'fixed' })} />
      );
    case 'fixed':
      return (
        <FixedCostsScreen onBack={back} onNext={() => push({ name: 'goal' })} />
      );
    case 'goal':
      return (
        <GoalScreen
          onBack={back}
          onNext={() =>
            needsPayerStep(o.incomes, o.fixedCosts)
              ? push({ name: 'payer' })
              : toRules()
          }
        />
      );
    case 'payer':
      return <PayerScreen onBack={back} onNext={toRules} />;
    case 'rules':
    case 'ruleDetail':
    case 'custom':
    case 'zero':
    case 'planReady':
    case 'home':
      // One provider for all plan screens: it stays mounted between them.
      return <PlanProvider>{planScreen(route)}</PlanProvider>;
  }

  function planScreen(r: PlanRoute): React.JSX.Element {
    const chosen = (c: ChosenPlan) => replace({ name: 'planReady', chosen: c });
    switch (r.name) {
      case 'rules':
        return (
          <RuleListScreen
            onOpen={key => push({ name: 'ruleDetail', key })}
            onCustom={() => push({ name: 'custom' })}
            onZero={() => push({ name: 'zero' })}
          />
        );
      case 'ruleDetail':
        return (
          <RuleDetailScreen optionKey={r.key} onBack={back} onChosen={chosen} />
        );
      case 'custom':
        return <CustomSplitScreen onBack={back} onChosen={chosen} />;
      case 'zero':
        return <ZeroBasedScreen onBack={back} onChosen={chosen} />;
      case 'planReady':
        return (
          <PlanReadyScreen
            chosen={r.chosen}
            onHome={() => replace({ name: 'home' })}
          />
        );
      case 'home':
        return <HomeScreen />;
    }
  }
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
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  text: { textAlign: 'center' },
});

export default AppRoot;
