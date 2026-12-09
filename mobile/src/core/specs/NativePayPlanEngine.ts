import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding to the Go money engine (ADR-0004, ADR-0007). Implemented in
 * Kotlin by PayPlanEngineModule on top of the gomobile AAR.
 */
export interface Spec extends TurboModule {
  /** Runs one engine method with a JSON request; resolves to the JSON envelope. */
  call(method: string, request: string): Promise<string>;
  /** Contract version compiled into the native engine. */
  contractVersion(): number;
}

export default TurboModuleRegistry.getEnforcing<Spec>('PayPlanEngine');
