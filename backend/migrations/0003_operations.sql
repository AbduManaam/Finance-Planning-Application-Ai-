-- Administrative operations. Retain the immutable history across upgrades.
ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_action_check;
ALTER TABLE admin_audit ADD COLUMN target_id uuid,
    ADD CONSTRAINT admin_audit_action_check CHECK (action IN
    ('provision','login','logout','session','audit.read','access','overview','health',
     'lookup','block','unblock','force-logout','requests','retry','tickets','open','claim','resolve',
     'content','save','publish','withdraw','flags','rollout'));

CREATE TABLE support_tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid REFERENCES users(id) ON DELETE SET NULL,
    category text NOT NULL CHECK (category IN ('access','backup','subscription','privacy','feedback')),
    state text NOT NULL DEFAULT 'open' CHECK (state IN ('open','assigned','resolved')),
    owner_id uuid REFERENCES admin_accounts(id),
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX one_active_case ON support_tickets(user_id,category) WHERE state <> 'resolved';
CREATE INDEX ticket_queue ON support_tickets(state,updated_at);

-- One editable draft per key. Published copies stay stable while the next draft is edited.
CREATE TABLE admin_content (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    kind text NOT NULL CHECK (kind IN ('announcement','template','preset','parser','assistant','flag')),
    name text NOT NULL CHECK (name ~ '^[a-z][a-z0-9_-]{1,47}$'),
    locale text NOT NULL CHECK (locale IN ('en','ml')),
    body text NOT NULL CHECK (length(body) BETWEEN 1 AND 600),
    published text,
    revision integer NOT NULL DEFAULT 1,
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(kind,name,locale)
);
REVOKE ALL ON support_tickets,admin_content FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON support_tickets,admin_content TO payplan_api_role;
