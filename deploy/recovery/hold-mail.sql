-- deploy/recovery/hold-mail.sql prevents replay before restored mail is reconciled.
-- Run as postgres only on a newly restored, fenced rehearsal target.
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

-- Even an unclaimed message in this snapshot may have been sent later.
-- Retain event keys, attempt counters and timestamps for the private review.
UPDATE public.notifications
   SET status='delivery_unknown', failure_reason='restore_delivery_unverified',
       next_attempt_at=NULL, "updatedAt"=now()
 WHERE channel='email'
   AND (status IN ('queued','sending') OR
        (status='delivery_unknown' AND
         (failure_reason IS DISTINCT FROM 'restore_delivery_unverified'
          OR next_attempt_at IS NOT NULL)));
COMMIT;
