import { PermissionsAndroid, Platform } from 'react-native';
import NativePayPlanAlerts from '../specs/NativePayPlanAlerts';

/** One alert for the phone to show; the same shape as domain/alerts PlannedAlert. */
export interface DeviceAlert {
  id: string;
  kind: string;
  fireAt: number;
  title: string;
  body: string;
  creditSince?: number;
}

/**
 * The phone side of money alerts (FR-42 to FR-44): saved choices, the
 * schedule and Android's notification permission. Everything stays on the
 * phone (FR-85).
 */
export interface AlertDevice {
  read(): Promise<string | null>;
  write(json: string): Promise<void>;
  schedule(alerts: DeviceAlert[]): Promise<void>;
  show(alerts: DeviceAlert[]): Promise<void>;
  /** True when PayPlan may show notifications. */
  allowed(): boolean;
  /** Shows Android's notification prompt (Android 13+); true if allowed. */
  ask(): Promise<boolean>;
  /** Opens the phone's notification settings for PayPlan. */
  openSettings(): void;
}

const needsPrompt = () =>
  Platform.OS === 'android' && Number(Platform.Version) >= 33;

export const alertDevice: AlertDevice = {
  read: () => NativePayPlanAlerts.read(),
  write: json => NativePayPlanAlerts.write(json),
  schedule: alerts => NativePayPlanAlerts.schedule(JSON.stringify(alerts)),
  show: alerts =>
    alerts.length === 0
      ? Promise.resolve()
      : NativePayPlanAlerts.show(JSON.stringify(alerts)),
  allowed: () => NativePayPlanAlerts.allowed(),
  ask: async () => {
    if (!needsPrompt()) {
      return NativePayPlanAlerts.allowed();
    }
    const r = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    );
    return (
      r === PermissionsAndroid.RESULTS.GRANTED && NativePayPlanAlerts.allowed()
    );
  },
  openSettings: () => NativePayPlanAlerts.openSettings(),
};
