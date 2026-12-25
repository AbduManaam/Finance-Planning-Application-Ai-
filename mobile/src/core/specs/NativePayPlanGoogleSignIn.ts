import type { TurboModule } from 'react-native';
import { TurboModuleRegistry } from 'react-native';

/** What one Google sign-in attempt returned. */
export interface GoogleSignInResult {
  /** ok, cancelled, no_account, busy or error. */
  status: string;
  /** The Google account's address when status is ok, else "". */
  email: string;
  /** Google's signed ID token when status is ok, else "". The backend verifies it (ADR-0006); never log it. */
  idToken: string;
  /** Credential Manager's error type when status is error, for diagnosis; never personal data. */
  errorType: string;
}

/**
 * Native binding to Android Credential Manager's "Sign in with Google"
 * (FR-1): Google's own bottom sheet lists the phone's accounts and returns a
 * signed ID token for PayPlan's web client. Implemented in Kotlin by
 * PayPlanGoogleSignInModule.
 */
export interface Spec extends TurboModule {
  isPreview(): boolean;
  signIn(serverClientId: string, nonce: string): Promise<GoogleSignInResult>;
}

// The picker is unavailable on hosts without this module.
export default TurboModuleRegistry.get<Spec>('PayPlanGoogleSignIn');
