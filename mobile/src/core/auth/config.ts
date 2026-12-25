const DEFAULT_API_BASE_URL = 'https://api.payplan.in';

const DEV_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

/**
 * Validates and normalizes the backend API base URL.
 *
 * Release builds strictly require `https://` matching Android's
 * `network_security_config.xml` (`cleartextTrafficPermitted="false"`).
 * Plaintext `http://` is permitted only in `__DEV__` for local loopback/emulator hosts.
 */
export function resolveApiBaseUrl(override?: string, isDev = __DEV__): string {
  const raw = (override ?? DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('Invalid API base URL');
  }

  if (parsed.protocol === 'https:') {
    return raw;
  }
  if (
    isDev &&
    parsed.protocol === 'http:' &&
    DEV_HTTP_HOSTS.has(parsed.hostname.toLowerCase())
  ) {
    return raw;
  }
  throw new Error('API base URL must use HTTPS');
}
