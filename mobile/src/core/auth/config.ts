const DEFAULT_API_BASE_URL = 'https://api.payplan.in';

const DEV_HTTP_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

/** Reads an optional environment override for the backend API base URL. */
export function readEnvApiBaseUrl(): string | undefined {
  if (typeof process === 'undefined' || !process.env) {
    return undefined;
  }
  const value = process.env.PAYPLAN_API_BASE_URL;
  return typeof value === 'string' && value.trim().length > 0
    ? value.trim()
    : undefined;
}

/**
 * Validates and normalizes the backend API base URL.
 *
 * Release builds strictly require `https://` matching Android's
 * `network_security_config.xml` (`cleartextTrafficPermitted="false"`).
 * Plaintext `http://` is permitted only in `__DEV__` for local loopback/emulator hosts.
 */
export function resolveApiBaseUrl(override?: string, isDev = __DEV__): string {
  const candidate = override !== undefined ? override : readEnvApiBaseUrl();
  const raw = (candidate ?? DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '');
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

/**
 * Returns the normalized backend base URL when explicitly configured and valid
 * for the current build mode, or `null` when auth backend is unconfigured/disallowed.
 */
export function getConfiguredApiBaseUrl(
  override?: string,
  isDev = __DEV__,
): string | null {
  const candidate =
    override !== undefined ? override.trim() : readEnvApiBaseUrl();
  if (!candidate) {
    return null;
  }
  try {
    return resolveApiBaseUrl(candidate, isDev);
  } catch {
    return null;
  }
}
