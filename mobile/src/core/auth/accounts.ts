import NativePayPlanAccounts from '../specs/NativePayPlanAccounts';
import type { AuthGateway } from './gateway';

/**
 * Demo builds: "Continue with Google" opens Android's own account chooser so
 * the user picks one of the phone's Google accounts, then continues as the
 * preview gateway does. Without the native module it behaves like that
 * gateway. Picking an account is not a sign-in; nothing leaves the phone.
 */
export function withAccountChooser(base: AuthGateway): AuthGateway {
  return {
    ...base,
    signInWithGoogle: async () => {
      if (NativePayPlanAccounts == null) {
        return base.signInWithGoogle();
      }
      const account = await NativePayPlanAccounts.chooseGoogleAccount();
      return account === ''
        ? { ok: false, reason: 'cancelled' }
        : { ok: true, value: { method: 'google', account } };
    },
  };
}
