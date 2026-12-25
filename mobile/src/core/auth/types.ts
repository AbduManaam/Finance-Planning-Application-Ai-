export type AuthLocale = 'en' | 'ml' | 'hi';
export type BackendAuthMethod = 'password' | 'google';

export interface StoredSession {
  accessToken: string;
  refreshToken: string;
  sessionId: string;
  expiresAt: string;
  authMethod: BackendAuthMethod;
}

export interface AuthMethodsSummary {
  password: boolean;
  google_linked: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  email_verified: boolean;
  preferred_locale: AuthLocale;
  auth_methods: AuthMethodsSummary;
  created_at: string;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: 'Bearer';
  expires_in: number;
  session_id: string;
  expires_at: string;
  user?: UserProfile;
}

export interface RegisterRequest {
  email: string;
  password: string;
  preferred_locale?: AuthLocale;
}

export interface LoginRequest {
  email: string;
  password: string;
  device_id?: string;
  platform?: 'android';
  app_version?: string;
}

export interface VerifyEmailRequest {
  token: string;
  current_password?: string;
  id_token?: string;
  challenge_id?: string;
  device_id?: string;
}

export interface ResendVerificationRequest {
  email: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  token: string;
  new_password: string;
}

export interface GoogleNonceRequest {
  device_id?: string;
  verification_token?: string;
}

export interface GoogleNonceResponse {
  challenge_id: string;
  nonce: string;
  expires_in: number;
}

export interface GoogleLoginRequest {
  id_token: string;
  challenge_id: string;
  device_id?: string;
  platform?: 'android';
  app_version?: string;
  preferred_locale?: AuthLocale;
}

export interface RefreshRequest {
  refresh_token: string;
  device_id: string;
}

export interface SessionSummary {
  id: string;
  device_id: string;
  auth_method: BackendAuthMethod;
  platform: 'android';
  app_version?: string | null;
  created_at: string;
  last_refreshed_at: string;
  expires_at: string;
  is_current: boolean;
}

export interface SessionListResponse {
  sessions: SessionSummary[];
}

export interface UpdateProfileRequest {
  preferred_locale: AuthLocale;
}

export interface LinkGoogleRequest {
  consent: true;
  current_password: string;
  id_token: string;
  challenge_id: string;
}

export interface DeleteAccountRequest {
  confirm: true;
  current_password?: string;
  google_id_token?: string;
  challenge_id?: string;
}

export interface DeletionResponse {
  deletion_request_id: string;
  status: 'queued';
  due_at: string;
}

export interface MessageResponse {
  message: string;
}

export interface ApiFieldError {
  field: string;
  reason: string;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    request_id: string;
    details?: ApiFieldError[];
  };
}

export type AuthClientErrorKind =
  | 'api'
  | 'network'
  | 'invalid_response'
  | 'unauthenticated';

export class AuthClientError extends Error {
  readonly kind: AuthClientErrorKind;
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly details?: ApiFieldError[];
  readonly retryAfterSeconds?: number;

  constructor(params: {
    kind: AuthClientErrorKind;
    message: string;
    status?: number;
    code: string;
    requestId?: string;
    details?: ApiFieldError[];
    retryAfterSeconds?: number;
  }) {
    super(params.message);
    this.name = 'AuthClientError';
    this.kind = params.kind;
    this.status = params.status ?? 0;
    this.code = params.code;
    this.requestId = params.requestId;
    this.details = params.details;
    this.retryAfterSeconds = params.retryAfterSeconds;
  }
}
