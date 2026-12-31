-- deploy/monitor/resources.sql reads aggregate PostgreSQL 17 usage without query text.
-- Use the operator's independently recorded system identifier for the target.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5s';
SELECT json_build_object(
  'databaseBytes', pg_database_size(current_database()),
  'clients', (SELECT count(*) FROM pg_stat_activity WHERE backend_type='client backend'),
  'slots', current_setting('max_connections')::int
         - current_setting('superuser_reserved_connections')::int
         - current_setting('reserved_connections')::int,
  'blocked', (SELECT count(*) FROM pg_stat_activity
              WHERE datname=current_database() AND wait_event_type='Lock'
              AND query_start <= now()-interval '30 seconds')
) FROM pg_control_system()
WHERE system_identifier::text = :'cluster' AND current_database()='nce'
  AND current_setting('server_version_num')::int / 10000 = 17
  AND NOT pg_is_in_recovery() AND pg_has_role(current_user, 'pg_read_all_stats','USAGE');
COMMIT;
