import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Updates or resets the Android Home screen Safe-to-Spend widget (M5).
 * Implemented in Kotlin by PayPlanWidgetModule.
 */
export interface Spec extends TurboModule {
  update(title: string, amountText: string, subtitle: string): void;
  clear(): void;
}

export default TurboModuleRegistry.get<Spec>('PayPlanWidget');
