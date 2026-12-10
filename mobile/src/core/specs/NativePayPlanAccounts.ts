import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/**
 * Native binding to Android's own account chooser (FR-1, demo builds): lists
 * the Google accounts on the phone so the user picks one. It returns only the
 * address the user picked; it does not sign in or read anything else.
 * Implemented in Kotlin by PayPlanAccountsModule.
 */
export interface Spec extends TurboModule {
  /** The picked Google account's address, or "" if the user cancelled. */
  chooseGoogleAccount(): Promise<string>;
}

// Not enforcing: tests and hosts without the module fall back to no chooser.
export default TurboModuleRegistry.get<Spec>('PayPlanAccounts');
