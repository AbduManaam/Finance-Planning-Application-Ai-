import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native side of Scan & Pay (FR-68, FR-69). PayPlan never pays and never
 * sees the UPI PIN (FR-101): it reads a QR with Google's code scanner and
 * hands a `upi://pay` link to the user's own UPI app. Implemented in Kotlin by
 * PayPlanScanPayModule.
 */
export interface Spec extends TurboModule {
  /**
   * Opens Google's code scanner (Play services; PayPlan needs no camera
   * permission and never sees the camera). Resolves to the QR text, or "" if
   * the user closed it. Rejects when the scanner is not available.
   */
  scanQr(): Promise<string>;
  /** True when an app on the phone can take a `upi://pay` link. */
  hasUpiApp(): Promise<boolean>;
  /**
   * Opens the user's UPI app with `uri` (only `upi://pay` links are sent).
   * Resolves to what the UPI app reported: success, failure, submitted,
   * unknown (it said nothing), or no_app.
   */
  payWithUpiApp(uri: string, chooserTitle: string): Promise<string>;
}

// Not enforcing: tests and hosts without the module see Scan & Pay as unavailable.
export default TurboModuleRegistry.get<Spec>('PayPlanScanPay');
