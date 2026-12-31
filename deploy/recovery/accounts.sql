-- deploy/recovery/accounts.sql quarantines the entire offline rehearsal restore.
-- Preserve the verified immutable point for later per-account reconciliation.
\set ON_ERROR_STOP on
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '60s';
SET LOCAL nce.restore_source = :'source_cluster';
SET LOCAL nce.restore_target = :'target_cluster';
DO $guard$
BEGIN
  IF current_database() <> 'nce' OR current_user <> 'postgres'
     OR current_setting('server_version_num')::int / 10000 <> 17
     OR current_setting('nce.bootstrap') <> 'rehearsal'
     OR current_setting('nce.restore_source') !~ '^[1-9][0-9]{15,19}$'
     OR current_setting('nce.restore_source') = current_setting('nce.restore_target')
     OR current_setting('nce.restore_target') <>
        (SELECT system_identifier::text FROM pg_control_system())
     OR pg_is_in_recovery()
     OR EXISTS (SELECT FROM pg_stat_activity WHERE datname=current_database()
                AND pid<>pg_backend_pid() AND backend_type='client backend')
     OR EXISTS (SELECT FROM pg_prepared_xacts WHERE database=current_database())
  THEN RAISE EXCEPTION 'Require an independently confirmed offline rehearsal restore';
  END IF;
END
$guard$;

-- Cover every family, including replaced, expired and soft-deleted sessions.
UPDATE public.auth_sessions SET revoked_at=now(), "updatedAt"=now()
 WHERE revoked_at IS NULL;
DELETE FROM public.google_link_challenges;
UPDATE public.users SET status='suspended', password_hash=NULL,
       password_reset_hash=NULL, password_reset_expires_at=NULL, "updatedAt"=now()
 WHERE status <> 'suspended' OR password_hash IS NOT NULL
    OR password_reset_hash IS NOT NULL OR password_reset_expires_at IS NOT NULL;

DO $verify$
BEGIN
  IF EXISTS (SELECT FROM public.auth_sessions WHERE revoked_at IS NULL)
     OR EXISTS (SELECT FROM public.google_link_challenges)
     OR EXISTS (SELECT FROM public.users WHERE status <> 'suspended'
         OR password_hash IS NOT NULL OR password_reset_hash IS NOT NULL
         OR password_reset_expires_at IS NOT NULL)
  THEN RAISE EXCEPTION 'Account quarantine incomplete';
  END IF;
END
$verify$;
COMMIT;
