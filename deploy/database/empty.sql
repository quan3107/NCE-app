-- deploy/database/empty.sql — guard every connectable database on the new cluster.
-- Objects in postgres and template1 are invisible from the nce session.
SET LOCAL search_path = pg_catalog;
DO $empty$
BEGIN
  IF current_user <> 'postgres' OR session_user <> 'postgres'
     OR current_database() <> current_setting('nce.expected_database')
     OR current_setting('server_version_num')::int / 10000 <> 17 THEN
    RAISE EXCEPTION 'Expected postgres in the selected PostgreSQL 17 database';
  END IF;
  IF EXISTS (SELECT FROM pg_database
             WHERE datname NOT IN ('nce', 'postgres', 'template0', 'template1')
                OR datallowconn <> (datname <> 'template0')
                OR datdba <> 'postgres'::regrole)
     OR EXISTS (SELECT FROM pg_roles WHERE rolname <> 'postgres' AND rolname !~ '^pg_')
     OR EXISTS (SELECT FROM pg_namespace
                WHERE nspname NOT IN ('public', 'pg_catalog', 'information_schema', 'pg_toast'))
     OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql')
     OR EXISTS (SELECT FROM pg_class WHERE relnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT FROM pg_proc WHERE pronamespace = 'public'::regnamespace)
     OR EXISTS (SELECT FROM pg_type WHERE typnamespace = 'public'::regnamespace)
     OR EXISTS (SELECT FROM pg_largeobject_metadata)
     OR EXISTS (SELECT FROM pg_foreign_server)
     OR EXISTS (SELECT FROM pg_publication) THEN
    RAISE EXCEPTION 'Expected an empty rehearsal cluster';
  END IF;
END
$empty$;
