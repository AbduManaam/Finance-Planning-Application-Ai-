-- Separate identities, sessions and audit trail. No FK to customers or backups.
CREATE TABLE admin_accounts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) BETWEEN 3 AND 320),
    role text NOT NULL CHECK (role IN ('super_admin','support','content')),
    password_phc text NOT NULL,
    totp_ciphertext bytea NOT NULL,
    last_step bigint NOT NULL DEFAULT -1,
    failures integer NOT NULL DEFAULT 0 CHECK (failures >= 0),
    locked_until timestamptz,
    enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE admin_sessions (
    token_hash bytea PRIMARY KEY CHECK (octet_length(token_hash) = 32),
    admin_id uuid NOT NULL UNIQUE REFERENCES admin_accounts(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

-- An operator changing access or replacing either credential revokes the session.
CREATE FUNCTION invalidate_admin_session() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM admin_sessions WHERE admin_id = OLD.id;
    RETURN NEW;
END
$$;
CREATE TRIGGER revoke_admin_session AFTER UPDATE OF enabled,role,email,password_phc,totp_ciphertext
ON admin_accounts FOR EACH ROW EXECUTE FUNCTION invalidate_admin_session();

CREATE TABLE admin_audit (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
    actor_id uuid,
    action text NOT NULL CHECK (action IN ('provision','login','logout','session','audit.read','access')),
    outcome text NOT NULL CHECK (outcome IN ('success','denied')),
    ip_hash bytea CHECK (ip_hash IS NULL OR octet_length(ip_hash) = 32)
);
REVOKE ALL ON admin_accounts, admin_sessions, admin_audit FROM PUBLIC, payplan_api_role;
GRANT SELECT, UPDATE (failures,locked_until,last_step) ON admin_accounts TO payplan_api_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON admin_sessions TO payplan_api_role;
GRANT SELECT, INSERT ON admin_audit TO payplan_api_role;
GRANT SELECT, INSERT, UPDATE ON admin_accounts TO payplan_migrator_role;
GRANT SELECT, DELETE ON admin_sessions TO payplan_migrator_role;
GRANT SELECT, INSERT ON admin_audit TO payplan_migrator_role;
CREATE FUNCTION protect_admin_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'admin audit is append only';
END
$$;
CREATE TRIGGER admin_audit_append_only BEFORE UPDATE OR DELETE OR TRUNCATE
ON admin_audit FOR EACH STATEMENT EXECUTE FUNCTION protect_admin_audit();
