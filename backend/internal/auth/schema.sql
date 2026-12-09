-- Apply explicitly with psql. Startup never modifies the database.
CREATE TABLE auth_users (
    id text PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auth_identities (
    provider text NOT NULL CHECK (provider IN ('phone', 'google')),
    subject_hash text NOT NULL,
    user_id text NOT NULL REFERENCES auth_users(id),
    PRIMARY KEY (provider, subject_hash)
);
CREATE TABLE auth_sessions (
    id text PRIMARY KEY,
    user_id text NOT NULL REFERENCES auth_users(id),
    device_hash text NOT NULL,
    provider text NOT NULL CHECK (provider IN ('phone', 'google')),
    expires_at timestamptz NOT NULL,
    revoked_at timestamptz
);
CREATE TABLE auth_refresh_tokens (
    token_hash text PRIMARY KEY,
    session_id text NOT NULL REFERENCES auth_sessions(id),
    used_at timestamptz
);
CREATE INDEX auth_refresh_session_idx ON auth_refresh_tokens(session_id);
