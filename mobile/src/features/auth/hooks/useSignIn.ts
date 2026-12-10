import { useCallback, useState } from 'react';
import {
  authGateway,
  isIndianMobile,
  type AuthFailure,
  type AuthGateway,
  type OtpRequest,
} from '../../../core/auth';

export type { AuthFailure, OtpRequest } from '../../../core/auth';

/** Digits only, at most 10: what the phone field keeps. */
export function cleanPhone(text: string): string {
  return text.replace(/\D/g, '').slice(0, 10);
}

/** Shows 9876543210 as "98765 43210". */
export function formatPhone(phone: string): string {
  return phone.length > 5 ? `${phone.slice(0, 5)} ${phone.slice(5)}` : phone;
}

/** State and actions for the sign-in screen. */
export function useSignIn(
  onSignedIn: () => void,
  onCodeSent: (phone: string, request: OtpRequest) => void,
  gateway: AuthGateway = authGateway,
) {
  const [phone, setPhoneRaw] = useState('');
  const [busy, setBusy] = useState<'google' | 'phone' | null>(null);
  const [error, setError] = useState<AuthFailure | null>(null);

  const setPhone = useCallback((text: string) => {
    setPhoneRaw(cleanPhone(text));
    setError(null);
  }, []);

  const google = useCallback(async () => {
    setBusy('google');
    setError(null);
    const r = await gateway.signInWithGoogle();
    setBusy(null);
    if (r.ok) {
      onSignedIn();
    } else if (r.reason !== 'cancelled') {
      setError(r.reason);
    }
  }, [gateway, onSignedIn]);

  const requestCode = useCallback(async () => {
    if (!isIndianMobile(phone)) {
      setError('invalid_phone');
      return;
    }
    setBusy('phone');
    setError(null);
    const r = await gateway.requestOtp(phone);
    setBusy(null);
    if (r.ok) {
      onCodeSent(phone, r.value);
    } else {
      setError(r.reason);
    }
  }, [gateway, onCodeSent, phone]);

  return {
    phone,
    setPhone,
    phoneValid: isIndianMobile(phone),
    busy,
    error,
    google,
    requestCode,
  };
}
