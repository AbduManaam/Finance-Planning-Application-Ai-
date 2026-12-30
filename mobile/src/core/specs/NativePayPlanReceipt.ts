import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding for Bill & Receipt Photo Storage (FR-106, M13). Implemented in
 * Kotlin by PayPlanReceiptModule. Captures/picks photos, compresses on-device
 * into app-private storage, shares via FileProvider, and removes deleted files.
 */
export interface Spec extends TurboModule {
  /**
   * Opens the device camera (requires CAMERA permission) and saves a
   * compressed JPEG into `filesDir/receipts`. Resolves to JSON
   * `{"filePath","fileSizeBytes","width","height"}` or "" when cancelled.
   */
  capturePhoto(): Promise<string>;
  /**
   * Opens Android's photo picker and saves a compressed JPEG into
   * `filesDir/receipts`. Resolves to JSON or "" when cancelled.
   */
  pickPhoto(): Promise<string>;
  /** Single-page document crop with camera or gallery import. */
  scanDocument(): Promise<string>;
  /** Shares a stored receipt JPEG through Android's share sheet. */
  shareReceipt(filePath: string, chooserTitle: string): Promise<boolean>;
  /** Deletes a stored receipt file owned by the app. */
  deleteFile(filePath: string): Promise<boolean>;
}

export default TurboModuleRegistry.get<Spec>('PayPlanReceipt');
