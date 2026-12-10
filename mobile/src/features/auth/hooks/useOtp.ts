import { useCallback, useEffect, useState } from 'react';
import {
  authGateway,
  type AuthFailure,
  type AuthGateway,
  type OtpRequest,
} from '../../../core/auth';

export const OTP_LENGTH = 6;

/** State and actions for the OTP screen, including the resend countdown. */
export function useOtp(
  phone: string,
  first: OtpRequest,
  onVerified: () => void,
  gateway: AuthGateway = authGateway,
) {
  const [request, setRequest] = useState(first);
  const [code, setCodeRaw] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(first.resendAfterSeconds);
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<AuthFailure | null>(null);

  useEffect(() => {
    if (secondsLeft <= 0) {
      return;
    }
    const timer = setTimeout(() => setSecondsLeft(s => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const verify = useCallback(
    async (value: string) => {
      setBusy(true);
      const r = await gateway.verifyOtp(request.requestId, value);
      setBusy(false);
      if (r.ok) {
        setVerified(true);
        onVerified();
      } else {
        setError(r.reason);
      }
    },
    [gateway, onVerified, request.requestId],
  );

  const setCode = useCallback(
    (text: string) => {
      const digits = text.replace(/\D/g, '').slice(0, OTP_LENGTH);
      setCodeRaw(digits);
      setError(null);
      if (digits.length === OTP_LENGTH) {
        verify(digits);
      }
    },
    [verify],
  );

  const resend = useCallback(async () => {
    setBusy(true);
    setError(null);
    const r = await gateway.requestOtp(phone);
    setBusy(false);
    if (r.ok) {
      setRequest(r.value);
      setCodeRaw('');
      setSecondsLeft(r.value.resendAfterSeconds);
    } else {
      setError(r.reason);
    }
  }, [gateway, phone]);

  return { code, setCode, secondsLeft, busy, verified, error, resend };
}
