import NativeScanPay from '../specs/NativePayPlanScanPay';

/** Null in tests and on hosts without the module: Scan & Pay is unavailable there. */
const NativePayPlanScanPay = NativeScanPay ?? null;

/**
 * The phone side of Scan & Pay (FR-68, FR-69): Google's code scanner and the
 * hand-off to the user's own UPI app. PayPlan never pays (FR-101).
 */
export interface ScanPayDevice {
  /** The scanned QR text; "" when the user closed the scanner. Throws when no scanner is available. */
  scanQr(): Promise<string>;
  hasUpiApp(): Promise<boolean>;
  /** What the UPI app reported: success, failure, submitted, unknown or no_app. */
  pay(link: string, chooserTitle: string): Promise<UpiOutcome>;
}

export type UpiOutcome =
  | 'success'
  | 'failure'
  | 'submitted'
  | 'unknown'
  | 'no_app';

const OUTCOMES: readonly string[] = [
  'success',
  'failure',
  'submitted',
  'unknown',
  'no_app',
];

export class ScannerUnavailable extends Error {
  constructor() {
    super('the code scanner is not available');
    this.name = 'ScannerUnavailable';
  }
}

export const scanPayDevice: ScanPayDevice = {
  scanQr: async () => {
    if (NativePayPlanScanPay === null) {
      throw new ScannerUnavailable();
    }
    try {
      return await NativePayPlanScanPay.scanQr();
    } catch {
      throw new ScannerUnavailable();
    }
  },
  hasUpiApp: async () =>
    NativePayPlanScanPay !== null && NativePayPlanScanPay.hasUpiApp(),
  pay: async (link, chooserTitle) => {
    if (NativePayPlanScanPay === null) {
      return 'no_app';
    }
    const r = await NativePayPlanScanPay.payWithUpiApp(link, chooserTitle);
    return OUTCOMES.includes(r) ? (r as UpiOutcome) : 'unknown';
  },
};
