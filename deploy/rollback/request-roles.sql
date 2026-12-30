-- deploy/rollback/request-roles.sql completes the fresh local cluster before pg_restore.
-- Run once as postgres after create_rehearsal_roles, before any object restore.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'nce' OR current_user <> 'postgres'
      OR current_setting('server_version_num')::int / 10000 <> 17
      OR pg_is_in_recovery()
      OR EXISTS (SELECT FROM pg_namespace WHERE nspname !~ '^pg_'
                 AND nspname NOT IN ('public','information_schema'))
      OR EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
      OR EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace)
      OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql') THEN
    RAISE EXCEPTION 'Expected a fresh rehearsal restore target';
  END IF;
END
$guard$;

CREATE ROLE nce_app_anon NOLOGIN;
CREATE ROLE nce_app_authenticated NOLOGIN;
GRANT anon TO nce_app_anon WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
GRANT authenticated TO nce_app_authenticated WITH ADMIN FALSE, INHERIT TRUE, SET FALSE;
GRANT nce_app_anon, nce_app_authenticated TO nce_runtime
  WITH ADMIN FALSE, INHERIT FALSE, SET TRUE;
COMMIT;
