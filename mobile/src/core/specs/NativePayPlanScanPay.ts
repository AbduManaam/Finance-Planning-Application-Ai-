import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native side of Scan & Pay (FR-68, FR-69). PayPlan never pays and never
 * sees the UPI PIN (FR-101): it reads a QR with on-device CameraX + ML Kit
 * or from a gallery image, and hands a `upi://pay` link to the user's own
 * UPI app. Implemented in Kotlin by PayPlanScanPayModule.
 */
export interface Spec extends TurboModule {
  /**
   * Opens the in-app QR scanner after OS camera permission. Resolves to the
   * QR text, or "" if the user closed it. Rejects with `permission_denied` or
   * `unavailable` on failure.
   */
  scanQr(): Promise<string>;
  /**
   * Opens Android's image picker and decodes the chosen image on-device.
   * Resolves to the QR text, or "" if cancelled. Rejects with `no_qr` when no
   * QR code is found or `unavailable` on read errors.
   */
  scanQrFromGallery(): Promise<string>;
  /** True when an app on the phone can take a `upi://pay` link. */
  hasUpiApp(): Promise<boolean>;
  /**
   * Opens the user's UPI app with `uri` (only `upi://pay` links are sent).
   * Resolves to what the UPI app reported: success, failure, submitted,
   * unknown (it said nothing), or no_app.
   */
  payWithUpiApp(uri: string, chooserTitle: string): Promise<string>;
  /** Copies a UPI ID or fallback detail to the device clipboard. */
  copyText(text: string): void;
}

// Not enforcing: tests and hosts without the module see Scan & Pay as unavailable.
export default TurboModuleRegistry.get<Spec>('PayPlanScanPay');
