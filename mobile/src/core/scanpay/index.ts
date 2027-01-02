import { Linking, PermissionsAndroid } from 'react-native';
import NativeScanPay from '../specs/NativePayPlanScanPay';

/** Null in tests and on hosts without the module: Scan & Pay is unavailable there. */
const NativePayPlanScanPay = NativeScanPay ?? null;

/**
 * The phone side of Scan & Pay (FR-68, FR-69): on-device CameraX + ML Kit QR
 * scanner and the hand-off to the user's own UPI app. PayPlan never pays (FR-101).
 */
export interface ScanPayDevice {
  /** Requests camera permission if needed, opens the scanner, returns QR text or "" on close. */
  scanQr(): Promise<string>;
  /** Opens Android's photo picker and reads a QR code from the chosen image. */
  scanQrFromGallery(): Promise<string>;
  hasUpiApp(): Promise<boolean>;
  /** What the UPI app reported: success, failure, submitted, unknown or no_app. */
  pay(link: string, chooserTitle: string): Promise<UpiOutcome>;
  /** Opens Android app settings so the user can turn camera access on. */
  openSettings(): Promise<void>;
  /** Copies a UPI ID to the device clipboard when direct hand-off needs fallback. */
  copyText?(text: string): void;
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

export class CameraPermissionDenied extends Error {
  constructor() {
    super('camera permission not granted');
    this.name = 'CameraPermissionDenied';
  }
}

export class NoQrInImage extends Error {
  constructor() {
    super('no QR code found in image');
    this.name = 'NoQrInImage';
  }
}

export class ScannerUnavailable extends Error {
  constructor() {
    super('the camera scanner is not available');
    this.name = 'ScannerUnavailable';
  }
}

export const scanPayDevice: ScanPayDevice = {
  scanQr: async () => {
    if (NativePayPlanScanPay === null) {
      throw new ScannerUnavailable();
    }
    const granted = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.CAMERA,
    );
    if (granted !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new CameraPermissionDenied();
    }
    try {
      return await NativePayPlanScanPay.scanQr();
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'permission_denied') {
        throw new CameraPermissionDenied();
      }
      throw new ScannerUnavailable();
    }
  },
  scanQrFromGallery: async () => {
    if (NativePayPlanScanPay === null) {
      throw new ScannerUnavailable();
    }
    try {
      return await NativePayPlanScanPay.scanQrFromGallery();
    } catch (e) {
      if ((e as { code?: unknown } | null)?.code === 'no_qr') {
        throw new NoQrInImage();
      }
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
  openSettings: async () => {
    await Linking.openSettings();
  },
  copyText: text => {
    NativePayPlanScanPay?.copyText?.(text);
  },
};
