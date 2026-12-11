import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Money alerts on the phone (FR-42 to FR-44, FR-84, FR-85). JavaScript works
 * out each alert; the phone stores the schedule encrypted, shows each one at
 * its time (also after a restart) and never contacts a server. Implemented by
 * PayPlanAlertsModule.
 */
export interface Spec extends TurboModule {
  /** The saved settings and memory as JSON, or null before the first save. */
  read(): Promise<string | null>;
  /** Saves settings and memory (JSON with no money in it). */
  write(json: string): Promise<void>;
  /** Replaces every scheduled alert with these (a JSON array). */
  schedule(json: string): Promise<void>;
  /** Shows these alerts now (a JSON array). */
  show(json: string): Promise<void>;
  /** True when Android lets PayPlan show notifications. */
  allowed(): boolean;
  /** Opens the phone's notification settings for this app. */
  openSettings(): void;
}

export default TurboModuleRegistry.getEnforcing<Spec>('PayPlanAlerts');
