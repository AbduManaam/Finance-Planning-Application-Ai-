-- PayPlan V1 Core Identity & Security Schema
-- Stores non-financial account identity, credentials, sessions, deletion tracking,
-- and append-only partitioned security audit logs.

CREATE TABLE users (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email             TEXT CHECK (
                          email IS NULL OR (
                              email = lower(btrim(email))
                              AND position('@' IN email) > 1
                              AND char_length(email) <= 320
                          )
                      ),
    email_verified    BOOLEAN NOT NULL DEFAULT FALSE,
    email_verified_at TIMESTAMPTZ,
    status            TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked', 'deleted')),
    preferred_locale  TEXT NOT NULL DEFAULT 'en' CHECK (preferred_locale IN ('en', 'ml', 'hi')),
    blocked_at        TIMESTAMPTZ,
    blocked_reason    TEXT,
    deleted_at        TIMESTAMPTZ,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_users_nondeleted_has_email CHECK (status = 'deleted' OR email IS NOT NULL),
    CONSTRAINT ck_users_verified_timestamp CHECK (
        (email_verified = FALSE AND email_verified_at IS NULL)
        OR (email_verified = TRUE AND email_verified_at IS NOT NULL)
    ),
    CONSTRAINT ck_users_deleted_timestamp CHECK (
        (status = 'deleted' AND deleted_at IS NOT NULL)
        OR (status <> 'deleted' AND deleted_at IS NULL)
    ),
    CONSTRAINT ck_users_blocked_timestamp CHECK (
        (status = 'blocked' AND blocked_at IS NOT NULL)
        OR (status <> 'blocked')
    )
);

CREATE UNIQUE INDEX uq_users_active_email ON users (email) WHERE email IS NOT NULL;

CREATE TABLE user_credentials (
    user_id             UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    password_hash       TEXT NOT NULL CHECK (password_hash LIKE '$argon2id$%'),
    password_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE oauth_identities (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    provider                TEXT NOT NULL CHECK (provider IN ('google')),
    provider_subject        TEXT NOT NULL CHECK (char_length(provider_subject) BETWEEN 1 AND 255),
    provider_email          TEXT CHECK (
                                provider_email IS NULL OR (
                                    provider_email = lower(btrim(provider_email))
                                    AND position('@' IN provider_email) > 1
                                    AND char_length(provider_email) <= 320
                                )
                            ),
    provider_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    linked_at               TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_login_at           TIMESTAMPTZ,
    CONSTRAINT uq_oauth_provider_subject UNIQUE (provider, provider_subject),
    CONSTRAINT uq_oauth_user_provider UNIQUE (user_id, provider)
);

CREATE TABLE email_action_tokens (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    purpose      TEXT NOT NULL CHECK (purpose IN ('email_verify', 'password_reset')),
    token_hash   BYTEA NOT NULL CONSTRAINT uq_email_action_tokens_hash UNIQUE CHECK (octet_length(token_hash) = 32),
    target_email TEXT NOT NULL CHECK (
                     target_email = lower(btrim(target_email))
                     AND position('@' IN target_email) > 1
                     AND char_length(target_email) <= 320
                 ),
    expires_at   TIMESTAMPTZ NOT NULL,
    used_at      TIMESTAMPTZ,
    revoked_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_email_action_tokens_expiry CHECK (expires_at > created_at),
    CONSTRAINT ck_email_action_tokens_state CHECK (used_at IS NULL OR revoked_at IS NULL)
);

CREATE INDEX ix_email_action_tokens_active_user_purpose
    ON email_action_tokens (user_id, purpose)
    WHERE used_at IS NULL AND revoked_at IS NULL;

CREATE INDEX ix_email_action_tokens_expires_at
    ON email_action_tokens (expires_at);

CREATE TABLE devices (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id                 UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_fingerprint_hash BYTEA NOT NULL CHECK (octet_length(device_fingerprint_hash) = 32),
    platform                TEXT NOT NULL DEFAULT 'android' CHECK (platform IN ('android')),
    app_version             TEXT CHECK (app_version IS NULL OR char_length(app_version) <= 32),
    is_active               BOOLEAN NOT NULL DEFAULT TRUE,
    last_seen_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at              TIMESTAMPTZ,
    created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_devices_user_fingerprint UNIQUE (user_id, device_fingerprint_hash)
);

CREATE INDEX ix_devices_user_active
    ON devices (user_id)
    WHERE is_active = TRUE AND revoked_at IS NULL;

CREATE TABLE user_sessions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    device_id         UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
    auth_method       TEXT NOT NULL CHECK (auth_method IN ('password', 'google')),
    expires_at        TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '15 days'),
    last_refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    revoked_at        TIMESTAMPTZ,
    revoked_reason    TEXT CHECK (
                          revoked_reason IS NULL OR revoked_reason IN (
                              'logout',
                              'reuse_detected',
                              'password_reset',
                              'force_logout',
                              'account_deleted'
                          )
                      ),
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_user_sessions_max_lifetime CHECK (
        expires_at > created_at AND expires_at <= created_at + INTERVAL '15 days'
    ),
    CONSTRAINT ck_user_sessions_revoked_state CHECK (
        (revoked_at IS NULL AND revoked_reason IS NULL)
        OR (revoked_at IS NOT NULL AND revoked_reason IS NOT NULL)
    )
);

CREATE INDEX ix_user_sessions_user_active
    ON user_sessions (user_id, expires_at)
    WHERE revoked_at IS NULL;

CREATE INDEX ix_user_sessions_expires_at
    ON user_sessions (expires_at);

CREATE OR REPLACE FUNCTION payplan_immutable_session_bounds()
RETURNS TRIGGER AS $$
BEGIN
    IF NEW.expires_at IS DISTINCT FROM OLD.expires_at
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.device_id IS DISTINCT FROM OLD.device_id THEN
        RAISE EXCEPTION 'user_sessions immutable fields cannot be modified' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_user_sessions_immutable_bounds
    BEFORE UPDATE ON user_sessions
    FOR EACH ROW
    EXECUTE FUNCTION payplan_immutable_session_bounds();

CREATE TABLE refresh_tokens (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id UUID NOT NULL REFERENCES user_sessions(id) ON DELETE CASCADE,
    parent_id  UUID REFERENCES refresh_tokens(id) ON DELETE SET NULL,
    token_hash BYTEA NOT NULL CONSTRAINT uq_refresh_tokens_hash UNIQUE CHECK (octet_length(token_hash) = 32),
    expires_at TIMESTAMPTZ NOT NULL,
    rotated_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_refresh_tokens_expiry CHECK (expires_at > created_at)
);

CREATE INDEX ix_refresh_tokens_session_id
    ON refresh_tokens (session_id);

CREATE OR REPLACE FUNCTION payplan_enforce_refresh_token_bounds()
RETURNS TRIGGER AS $$
DECLARE
    sess_expires TIMESTAMPTZ;
    parent_sess  UUID;
BEGIN
    SELECT expires_at INTO sess_expires
    FROM user_sessions
    WHERE id = NEW.session_id;

    IF sess_expires IS NULL THEN
        RAISE EXCEPTION 'refresh_tokens session_id % does not exist', NEW.session_id USING ERRCODE = '23503';
    END IF;

    IF NEW.expires_at > sess_expires THEN
        RAISE EXCEPTION 'refresh_tokens expires_at cannot exceed parent user_sessions.expires_at' USING ERRCODE = '23514';
    END IF;

    IF NEW.parent_id IS NOT NULL THEN
        SELECT session_id INTO parent_sess
        FROM refresh_tokens
        WHERE id = NEW.parent_id;
        IF parent_sess IS DISTINCT FROM NEW.session_id THEN
            RAISE EXCEPTION 'refresh_tokens parent_id must belong to the same session_id' USING ERRCODE = '23514';
        END IF;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_refresh_tokens_bounds
    BEFORE INSERT OR UPDATE ON refresh_tokens
    FOR EACH ROW
    EXECUTE FUNCTION payplan_enforce_refresh_token_bounds();

CREATE TABLE deletion_requests (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID REFERENCES users(id) ON DELETE SET NULL,
    user_id_hash   BYTEA NOT NULL CHECK (octet_length(user_id_hash) = 32),
    source         TEXT NOT NULL CHECK (source IN ('in_app', 'web', 'support')),
    status         TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'in_progress', 'completed', 'failed')),
    requested_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    due_at         TIMESTAMPTZ NOT NULL DEFAULT (now() + INTERVAL '30 days'),
    completed_at   TIMESTAMPTZ,
    failure_reason TEXT,
    CONSTRAINT ck_deletion_requests_due CHECK (due_at >= requested_at)
);

CREATE INDEX ix_deletion_requests_pending
    ON deletion_requests (status, due_at)
    WHERE status IN ('queued', 'in_progress', 'failed');

CREATE TABLE security_audit_logs (
    id             UUID NOT NULL DEFAULT gen_random_uuid(),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    actor_type     TEXT NOT NULL CHECK (actor_type IN ('user', 'system')),
    actor_id       UUID,
    target_user_id UUID,
    device_id      UUID,
    session_id     UUID,
    event_type     TEXT NOT NULL CHECK (char_length(event_type) BETWEEN 1 AND 64),
    outcome        TEXT NOT NULL CHECK (outcome IN ('success', 'denied', 'error')),
    ip_hash        BYTEA CHECK (ip_hash IS NULL OR octet_length(ip_hash) = 32),
    metadata       JSONB NOT NULL DEFAULT '{}'::jsonb,
    PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);

CREATE INDEX ix_security_audit_logs_target_time
    ON security_audit_logs (target_user_id, created_at DESC)
    WHERE target_user_id IS NOT NULL;

CREATE INDEX ix_security_audit_logs_event_time
    ON security_audit_logs (event_type, created_at DESC);

-- Pre-create monthly security_audit_logs partitions for current month through +3 months.
DO $$
DECLARE
    month_start TIMESTAMPTZ := date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
    i           INT;
    p_start     TIMESTAMPTZ;
    p_end       TIMESTAMPTZ;
    part_name   TEXT;
BEGIN
    FOR i IN 0..3 LOOP
        p_start := month_start + (i * INTERVAL '1 month');
        p_end   := month_start + ((i + 1) * INTERVAL '1 month');
        part_name := format('security_audit_logs_%s', to_char(p_start AT TIME ZONE 'UTC', 'YYYY_MM'));
        EXECUTE format(
            'CREATE TABLE IF NOT EXISTS %I PARTITION OF security_audit_logs FOR VALUES FROM (%L) TO (%L)',
            part_name,
            p_start,
            p_end
        );
    END LOOP;
END;
$$;

-- Least-privilege runtime role: full CRUD on mutable identity tables,
-- SELECT-only on schema_migrations, and strictly append-only (SELECT, INSERT) on security_audit_logs.
DO $$
BEGIN
    BEGIN
        CREATE ROLE payplan_api_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    EXCEPTION WHEN duplicate_object THEN
        NULL;
    END;

    BEGIN
        CREATE ROLE payplan_migrator_role NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
    EXCEPTION WHEN duplicate_object THEN
        NULL;
    END;
END;
$$;

DO $$
DECLARE
    cur_schema TEXT := current_schema();
BEGIN
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO payplan_api_role', cur_schema);
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA %I TO payplan_migrator_role', cur_schema);
END;
$$;

REVOKE ALL ON schema_migrations FROM PUBLIC, payplan_api_role;
GRANT SELECT ON schema_migrations TO payplan_api_role;
GRANT ALL ON schema_migrations TO payplan_migrator_role;

REVOKE ALL ON users, user_credentials, oauth_identities, email_action_tokens, devices, user_sessions, refresh_tokens, deletion_requests FROM PUBLIC, payplan_api_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON users, user_credentials, oauth_identities, email_action_tokens, devices, user_sessions, refresh_tokens, deletion_requests TO payplan_api_role;
GRANT ALL ON users, user_credentials, oauth_identities, email_action_tokens, devices, user_sessions, refresh_tokens, deletion_requests TO payplan_migrator_role;

REVOKE ALL ON security_audit_logs FROM PUBLIC, payplan_api_role;
GRANT SELECT, INSERT ON security_audit_logs TO payplan_api_role;
GRANT ALL ON security_audit_logs TO payplan_migrator_role;
