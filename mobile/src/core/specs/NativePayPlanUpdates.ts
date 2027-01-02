import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

export interface Spec extends TurboModule {
  snapshot(language: string, refresh: boolean): Promise<string>;
  dismiss(key: string): Promise<void>;
}

export default TurboModuleRegistry.get<Spec>('PayPlanUpdates');
