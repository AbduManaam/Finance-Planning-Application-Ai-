import { PermissionsAndroid, Platform } from 'react-native';
import NativePayPlanSms from '../specs/NativePayPlanSms';

/**
 * The phone side of bank SMS tracking (FR-27, FR-78): Android permissions and
 * the inbox catch-up. SMS text stays in native code; screens read the parsed
 * items through the store.
 */
export interface SmsDevice {
  /** True when SMS can be read and received. */
  permitted(): Promise<boolean>;
  /**
   * Shows Android's prompts for SMS (and notifications on Android 13+).
   * Call only after the in-app disclosure (Play policy). True if SMS was allowed.
   */
  requestPermission(): Promise<boolean>;
  /** Reads bank SMS the receiver missed; how many new items wait. */
  catchUp(): Promise<number>;
  clearNotifications(): void;
}

type Permission =
  (typeof PermissionsAndroid.PERMISSIONS)[keyof typeof PermissionsAndroid.PERMISSIONS];

const SMS: Permission[] = [
  PermissionsAndroid.PERMISSIONS.RECEIVE_SMS,
  PermissionsAndroid.PERMISSIONS.READ_SMS,
];

export const smsDevice: SmsDevice = {
  permitted: async () => {
    const results = await Promise.all(
      SMS.map(p => PermissionsAndroid.check(p)),
    );
    return results.every(Boolean);
  },
  requestPermission: async () => {
    const asked: Permission[] = [...SMS];
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      asked.push(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS);
    }
    const result = await PermissionsAndroid.requestMultiple(asked);
    // Notifications are optional: the review list works without them.
    return SMS.every(p => result[p] === PermissionsAndroid.RESULTS.GRANTED);
  },
  catchUp: () => NativePayPlanSms.catchUp(),
  clearNotifications: () => NativePayPlanSms.clearNotifications(),
};

export type HistoryDays = 30 | 60 | 90;

export interface BankHistoryItem {
  id: string;
  date: string;
  amountPaise: number;
  direction: 'debit' | 'credit';
  atm: boolean;
  who: string;
  account: string;
}

export interface BankHistory {
  scanned: number;
  other: number;
  ignored: number;
  duplicates: number;
  items: BankHistoryItem[];
}

export async function previewHistory(days: HistoryDays): Promise<BankHistory> {
  return JSON.parse(await NativePayPlanSms.previewHistory(days));
}

export function confirmHistory(
  days: HistoryDays,
  ids: string[],
): Promise<number> {
  return NativePayPlanSms.confirmHistory(days, JSON.stringify(ids));
}
