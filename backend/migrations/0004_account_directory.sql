-- Audit directory access without recording search terms or returned addresses.
ALTER TABLE admin_audit DROP CONSTRAINT admin_audit_action_check;
ALTER TABLE admin_audit ADD CONSTRAINT admin_audit_action_check CHECK (action IN
    ('provision','login','logout','session','audit.read','access','overview','health',
     'directory','lookup','block','unblock','force-logout','requests','retry','tickets','open','claim','resolve',
     'content','save','publish','withdraw','flags','rollout'));
