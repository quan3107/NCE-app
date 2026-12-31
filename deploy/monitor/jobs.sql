-- deploy/monitor/jobs.sql detects silent schedules, stuck leases and terminal work.
-- No payloads, error text, object keys, user data or job identifiers leave the database.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';
SET LOCAL row_security = off;
SET LOCAL timezone = 'UTC';
WITH required(name, cron, since) AS (
  VALUES ('notifications.due-soon','*/1 * * * *', now()-interval '5 minutes'),
         ('notifications.deliver-queued','*/1 * * * *', now()-interval '5 minutes'),
         -- The most recent 03:17 run whose 30-minute grace period has elapsed.
         ('cleanup.retention','17 3 * * *',
          date_trunc('day',now()-interval '3 hours 47 minutes')+interval '3 hours 17 minutes')
), ai AS (
  SELECT status::text, updated_at, last_attempt_at, next_retry_at
    FROM public.ai_feedback_drafts WHERE deleted_at IS NULL
  UNION ALL
  SELECT status::text, updated_at, last_attempt_at, next_retry_at
    FROM public.ai_objective_explanations WHERE deleted_at IS NULL
)
SELECT json_build_object(
  'schedule', EXISTS (SELECT FROM required r WHERE
    NOT EXISTS (SELECT FROM pgboss.schedule s WHERE s.name=r.name AND s.key=''
                AND s.cron=r.cron AND s.timezone='UTC')
    OR NOT EXISTS (SELECT FROM pgboss.job j WHERE j.name=r.name AND j.state='completed'
                   AND j.completed_on BETWEEN r.since AND now() AND j.created_on >= r.since)),
  'failed', EXISTS (SELECT FROM pgboss.job WHERE state='failed'),
  'stalled', EXISTS (SELECT FROM pgboss.job WHERE
    (state IN ('created','retry') AND start_after <= now()-interval '5 minutes') OR
    (state='active' AND (started_on IS NULL OR started_on>now() OR
      started_on <= now()-make_interval(secs=>least(expire_seconds,900))))),
  'notification', EXISTS (SELECT FROM public.notifications WHERE "deletedAt" IS NULL AND (
    status IN ('failed','dead_letter','delivery_unknown') OR
    (status='sending' AND (last_attempt_at IS NULL OR last_attempt_at<=now()-interval '15 minutes')) OR
    (status='queued' AND coalesce(next_attempt_at,"createdAt")<=now()-interval '5 minutes'))),
  'ai', EXISTS (SELECT FROM ai WHERE
    -- A failed finalization can still have a scheduled pg-boss retry.
    (status='failed' AND (next_retry_at IS NULL OR
                         next_retry_at<=now()-interval '5 minutes')) OR
    (status='running' AND coalesce(last_attempt_at,updated_at)<=now()-interval '15 minutes') OR
    (status='queued' AND coalesce(next_retry_at,updated_at)<=now()-interval '5 minutes'))
) FROM pg_control_system()
WHERE system_identifier::text=:'cluster' AND current_database()='nce'
  AND current_setting('server_version_num')::int / 10000 = 17 AND NOT pg_is_in_recovery();
COMMIT;
