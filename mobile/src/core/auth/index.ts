import {
  createAuthClient,
  type AuthClient,
  type AuthClientOptions,
} from './client';
import { getConfiguredApiBaseUrl } from './config';
import {
  createUnavailableAuthClient,
  unavailableGateway,
  type AuthGateway,
} from './gateway';
import { withGoogleSignIn } from './google';
import { nativeAuthSessionStorage } from './sessionStorage';

export * from './gateway';
export * from './google';
export * from './config';
export * from './types';
export * from './sessionStorage';
export * from './client';

/**
 * Builds the backend AuthClient from environment/explicit configuration.
 * When no valid backend URL is configured (or cleartext HTTP is given in a
 * release build), returns a safe unavailable client so offline planning (FR-1)
 * keeps working without errors or cleartext requests.
 */
export function createEnvironmentAuthClient(
  options: AuthClientOptions = {},
): AuthClient {
  const baseUrl = getConfiguredApiBaseUrl(options.baseUrl, options.isDev);
  if (!baseUrl) {
    return createUnavailableAuthClient();
  }
  return createAuthClient({
    ...options,
    baseUrl,
    storage: options.storage ?? nativeAuthSessionStorage,
  });
}

/**
 * Builds the environment-driven AuthGateway: wires Android Credential Manager
 * Google sign-in only when a valid backend URL is configured for this build;
 * otherwise keeps unavailable fallback behavior.
 */
export function createEnvironmentAuthGateway(options?: {
  baseUrl?: string;
  isDev?: boolean;
}): AuthGateway {
  const baseUrl = getConfiguredApiBaseUrl(options?.baseUrl, options?.isDev);
  if (!baseUrl) {
    return unavailableGateway;
  }
  return withGoogleSignIn(unavailableGateway);
}

export const authGateway = createEnvironmentAuthGateway();
export const authClient = createEnvironmentAuthClient();
