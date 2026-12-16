import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native side of bank SMS tracking (FR-27, FR-78). SMS are read and parsed in
 * Kotlin; JavaScript only ever sees the parsed fields through the store, never
 * SMS text (FR-29). Implemented by PayPlanSmsModule.
 */
export interface Spec extends TurboModule {
  /** Reads bank SMS the receiver missed; resolves to how many new items wait. */
  catchUp(): Promise<number>;
  previewHistory(days: number): Promise<string>;
  confirmHistory(days: number, hashes: string): Promise<number>;
  /** Clears the "which bucket?" notifications once the review list is open. */
  clearNotifications(): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('PayPlanSms');
