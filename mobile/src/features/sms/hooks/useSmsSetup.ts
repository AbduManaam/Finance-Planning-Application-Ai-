import { AppState } from 'react-native';
import { useCallback, useEffect, useState } from 'react';
import { smsDevice, type SmsDevice } from '../../../core/sms';
import {
  store as appStore,
  StoreError,
  type PayPlanStore,
  type SmsAccount,
  type SmsRule,
} from '../../../core/store';
import { addDays, isoDay } from '../../../domain/cycle';

/** "Not now" asks again after a week (app-spec §5). */
export const ASK_AGAIN_DAYS = 7;

export interface SmsSetupDeps {
  store: Pick<
    PayPlanStore,
    | 'smsSettings'
    | 'setSmsEnabled'
    | 'smsAskAfter'
    | 'smsAccounts'
    | 'setSmsAccountTracked'
    | 'smsRules'
    | 'deleteSmsRule'
  >;
  device: Pick<SmsDevice, 'permitted' | 'requestPermission' | 'catchUp'>;
  today: () => Date;
}

const defaults: SmsSetupDeps = {
  store: appStore,
  device: smsDevice,
  today: () => new Date(),
};

export interface SmsSetupState {
  loaded: boolean;
  /** The user allowed tracking in PayPlan. */
  enabled: boolean;
  /** Android lets PayPlan read SMS. Tracking works only with both. */
  permitted: boolean;
  /** Android said no: the user must allow it in the phone's settings. */
  denied: boolean;
  accounts: SmsAccount[];
  rules: SmsRule[];
  busy: boolean;
  failed: boolean;
}

/**
 * Turning bank SMS tracking on and off (FR-27). The Android prompt only
 * comes after the user taps Allow on PayPlan's own disclosure (Play policy);
 * tracking stays optional and everything else works without it.
 */
export function useSmsSetup(deps: SmsSetupDeps = defaults) {
  const { store, device, today } = deps;
  const [state, setState] = useState<SmsSetupState>({
    loaded: false,
    enabled: false,
    permitted: false,
    denied: false,
    accounts: [],
    rules: [],
    busy: false,
    failed: false,
  });

  const load = useCallback(async () => {
    try {
      const [settings, permitted, accounts, rules] = await Promise.all([
        store.smsSettings(),
        device.permitted(),
        store.smsAccounts(),
        store.smsRules(),
      ]);
      setState(s => ({
        ...s,
        loaded: true,
        enabled: settings.enabled,
        permitted,
        accounts,
        rules,
      }));
    } catch (e) {
      if (!(e instanceof StoreError)) {
        throw e;
      }
      setState(s => ({ ...s, loaded: true, failed: true }));
    }
  }, [store, device]);

  useEffect(() => {
    load();
    const subscription = AppState.addEventListener('change', next => {
      if (next === 'active') load();
    });
    return () => subscription.remove();
  }, [load]);

  const run = useCallback(
    async (work: () => Promise<unknown>) => {
      setState(s => ({ ...s, busy: true, failed: false }));
      try {
        await work();
      } catch (e) {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        setState(s => ({ ...s, failed: true }));
      } finally {
        setState(s => ({ ...s, busy: false }));
      }
      await load();
    },
    [load],
  );

  /** "Allow SMS tracking" on the disclosure. True when tracking is now on. */
  const allow = useCallback(async (): Promise<boolean> => {
    let on = false;
    await run(async () => {
      const granted = await device.requestPermission();
      setState(s => ({ ...s, denied: !granted }));
      if (!granted) {
        return;
      }
      await store.setSmsEnabled(true);
      on = true;
      // This month's bank SMS, read once (app-spec: current cycle only).
      await device.catchUp().catch(() => 0);
    });
    return on;
  }, [run, device, store]);

  /** "Not now": ask again in a week. */
  const notNow = useCallback(
    () =>
      run(() => store.smsAskAfter(addDays(isoDay(today()), ASK_AGAIN_DAYS))),
    [run, store, today],
  );

  const turnOff = useCallback(
    () => run(() => store.setSmsEnabled(false)),
    [run, store],
  );

  const setAccountTracked = useCallback(
    (last4: string, tracked: boolean) =>
      run(() => store.setSmsAccountTracked(last4, tracked)),
    [run, store],
  );

  const removeRule = useCallback(
    (id: number) => run(() => store.deleteSmsRule(id)),
    [run, store],
  );

  return {
    ...state,
    /** Tracking is really running: allowed in PayPlan and by Android. */
    active: state.enabled && state.permitted,
    allow,
    notNow,
    turnOff,
    setAccountTracked,
    removeRule,
    reload: load,
  };
}
