import type { CodegenTypes, TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding to the encrypted on-phone database (ADR-0005, ADR-0007).
 * Implemented in Kotlin by PayPlanStoreModule over android/core-data.
 */
export interface Spec extends TurboModule {
  /** Runs one store method with a JSON request; resolves to the JSON envelope. */
  call(method: string, request: string): Promise<string>;
  /** Fires with an area ("profile", "inputs", "plan", "ledger" or "sms") whenever its data changes. */
  readonly onChanged: CodegenTypes.EventEmitter<string>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('PayPlanStore');
