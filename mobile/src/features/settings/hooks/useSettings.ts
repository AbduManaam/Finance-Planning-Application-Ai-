import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { lock as appLock, type LockTransport } from '../../../core/lock';
import {
  store as appStore,
  type Font,
  type Language,
  type PayPlanStore,
} from '../../../core/store';
import { createAppLockController } from '../../../domain/lock';

/** Default comfortable daily spend floor: ₹200/day (FR-18, D-5). */
export const DEFAULT_DAILY_FLOOR_PAISE = 20000;

/** What Settings needs from outside; real modules in the app, fakes in tests. */
export interface SettingsDeps {
  lock: LockTransport;
  store: Pick<
    PayPlanStore,
    'profile' | 'setLanguage' | 'setAppLock' | 'setFont' | 'setDailyFloor'
  >;
  /** Opens the phone's security settings, where the user sets a screen lock. */
  openSecuritySettings: () => Promise<void>;
}

const defaults: SettingsDeps = {
  lock: appLock,
  store: appStore,
  openSecuritySettings: () =>
    Linking.sendIntent('android.settings.SECURITY_SETTINGS').catch(() =>
      Linking.openSettings(),
    ),
};

export interface SettingsState {
  loaded: boolean;
  language: Language;
  /** The stored font; Settings maps unknown values to the phone's own. */
  font: string;
  /** Comfortable minimum daily spend in paise (FR-18, D-5). */
  dailyFloorPaise: number;
  lockEnabled: boolean;
  /** False when the phone has no screen lock: the switch explains instead. */
  lockAvailable: boolean;
  /** The "set a screen lock first" dialog is open. */
  explaining: boolean;
  busy: boolean;
  failed: boolean;
}

/**
 * Settings (FR-3, FR-4): language and the app lock switch. Turning the lock on
 * needs a phone screen lock and one successful unlock; turning it off is
 * always allowed, even if the screen lock was removed since.
 */
export function useSettings(
  onLanguage: (language: Language) => void,
  deps: SettingsDeps = defaults,
  onFont: (font: Font) => void = () => {},
) {
  const { lock, store, openSecuritySettings } = deps;
  const controller = useMemo(
    () => createAppLockController(lock, store),
    [lock, store],
  );
  const [state, setState] = useState<SettingsState>({
    loaded: false,
    language: 'en',
    font: 'system',
    dailyFloorPaise: DEFAULT_DAILY_FLOOR_PAISE,
    lockEnabled: false,
    lockAvailable: lock.isAvailable(),
    explaining: false,
    busy: false,
    failed: false,
  });
  const patch = (p: Partial<SettingsState>) => setState(s => ({ ...s, ...p }));

  useEffect(() => {
    store
      .profile()
      .then(profile =>
        patch({
          loaded: true,
          language: profile?.language ?? 'en',
          font: profile?.font ?? 'system',
          dailyFloorPaise:
            profile?.dailyFloorPaise ?? DEFAULT_DAILY_FLOOR_PAISE,
          lockEnabled: profile?.appLockEnabled ?? false,
        }),
      )
      .catch(() => patch({ loaded: true, failed: true }));
  }, [store]);

  // The user may set a screen lock in the phone's settings and come back.
  useEffect(() => {
    const sub = AppState.addEventListener('change', s => {
      if (s === 'active') {
        patch({ lockAvailable: lock.isAvailable() });
      }
    });
    return () => sub.remove();
  }, [lock]);

  /** Runs one change, showing busy and a failure if the store refuses it. */
  const run = useCallback(async (change: () => Promise<void>) => {
    patch({ busy: true, failed: false });
    try {
      await change();
      patch({ busy: false });
    } catch {
      patch({ busy: false, failed: true });
    }
  }, []);

  const chooseLanguage = (language: Language) =>
    run(async () => {
      await store.setLanguage(language);
      patch({ language });
      onLanguage(language);
    });

  const chooseFont = (font: Font) =>
    run(async () => {
      await store.setFont(font);
      patch({ font });
      onFont(font);
    });

  const saveDailyFloor = (paise: number) =>
    run(async () => {
      await store.setDailyFloor(paise);
      patch({ dailyFloorPaise: paise });
    });

  const setLock = (wanted: boolean, promptTitle: string) => {
    if (!wanted) {
      return run(async () => {
        await controller.disable();
        patch({ lockEnabled: false });
      });
    }
    if (!lock.isAvailable()) {
      patch({ lockAvailable: false, explaining: true });
      return Promise.resolve();
    }
    return run(async () => {
      const result = await controller.enable(promptTitle);
      if (result === 'enabled') {
        patch({ lockEnabled: true });
      } else if (result === 'no_screen_lock') {
        patch({ lockAvailable: false, explaining: true });
      }
    });
  };

  return {
    ...state,
    chooseLanguage,
    chooseFont,
    saveDailyFloor,
    setLock,
    closeExplain: () => patch({ explaining: false }),
    isPrivacyScreenEnabled: () => lock.isPrivacyScreenEnabled?.() ?? true,
    setPrivacyScreen: (enabled: boolean) => lock.setPrivacyScreen?.(enabled),
    setThemeMode: (mode: string) => lock.setThemeMode?.(mode),
    openSecuritySettings: () => {
      patch({ explaining: false });
      return openSecuritySettings();
    },
  };
}
