import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { alertDevice, type AlertDevice } from '../../../core/alerts';
import {
  DEFAULT_ALERT_SETTINGS,
  EMPTY_MEMORY,
  alertStateJson,
  readAlertState,
  type AlertSettings,
  type AlertState,
} from '../../../domain/alerts';

export type Toggle = 'limits' | 'salary' | 'bills' | 'weekly' | 'quiet';

/** Quiet hours move in steps of half an hour. */
export const QUIET_STEP = 30;
const DAY = 24 * 60;

export interface AlertSettingsState {
  loaded: boolean;
  settings: AlertSettings;
  /** False when Android does not let PayPlan show notifications. */
  allowed: boolean;
  failed: boolean;
}

/**
 * Alerts in Settings (FR-44): which alerts to get and the quiet hours. Each
 * change is saved at once and `onChanged` plans the alerts again, so an
 * alert turned off never fires.
 */
export function useAlertSettings(
  onChanged: () => void,
  device: AlertDevice = alertDevice,
) {
  const [state, setState] = useState<AlertSettingsState>({
    loaded: false,
    settings: DEFAULT_ALERT_SETTINGS,
    allowed: true,
    failed: false,
  });
  const [saved, setSaved] = useState<AlertState>({
    settings: DEFAULT_ALERT_SETTINGS,
    memory: EMPTY_MEMORY,
  });
  const allowedRef = useRef(true);

  useEffect(() => {
    let live = true;
    device
      .read()
      .then(json => {
        if (!live) {
          return;
        }
        const read = readAlertState(json);
        const nowAllowed = device.allowed();
        allowedRef.current = nowAllowed;
        setSaved(read);
        setState(st => ({
          ...st,
          loaded: true,
          settings: read.settings,
          allowed: nowAllowed,
        }));
      })
      .catch(
        () => live && setState(st => ({ ...st, loaded: true, failed: true })),
      );
    // The user may allow notifications in the phone's settings and come back.
    const sub = AppState.addEventListener('change', next => {
      if (next === 'active') {
        const nowAllowed = device.allowed();
        const turnedOn = !allowedRef.current && nowAllowed;
        allowedRef.current = nowAllowed;
        setState(st => ({ ...st, allowed: nowAllowed }));
        if (turnedOn) {
          onChanged();
        }
      }
    });
    return () => {
      live = false;
      sub?.remove();
    };
  }, [device, onChanged]);

  const save = useCallback(
    async (settings: AlertSettings) => {
      // Re-read the memory: Home may have planned alerts since.
      let memory = saved.memory;
      try {
        memory = readAlertState(await device.read()).memory;
        const next = { settings, memory };
        await device.write(alertStateJson(next));
        setSaved(next);
        setState(st => ({ ...st, settings, failed: false }));
        onChanged();
      } catch {
        setState(st => ({ ...st, failed: true }));
      }
    },
    [device, onChanged, saved.memory],
  );

  const toggle = (key: Toggle) =>
    save({ ...state.settings, [key]: !state.settings[key] });

  /** Moves the start or end of quiet hours by `steps` half hours, wrapping round midnight. */
  const shift = (which: 'quietFrom' | 'quietTo', steps: number) =>
    save({
      ...state.settings,
      [which]:
        (((state.settings[which] + steps * QUIET_STEP) % DAY) + DAY) % DAY,
    });

  const allow = async () => {
    const ok = await device.ask().catch(() => false);
    if (!ok) {
      device.openSettings();
    }
    setState(st => ({ ...st, allowed: device.allowed() }));
  };

  return { ...state, toggle, shift, allow };
}
