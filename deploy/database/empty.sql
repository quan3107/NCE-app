-- deploy/database/empty.sql — guard every connectable database on the new cluster.
-- Objects in postgres and template1 are invisible from the nce session.
SET LOCAL search_path = pg_catalog;
DO $empty$
DECLARE
  -- PostgreSQL 17 src/include/access/transam.h reserves lower OIDs for initdb.
  -- Check objects even in built-in schemas such as information_schema.
  first_normal_object_id CONSTANT oid := 16384;
BEGIN
  IF current_user <> 'postgres' OR session_user <> 'postgres'
     OR current_database() <> current_setting('nce.expected_database')
     OR current_setting('server_version_num')::int / 10000 <> 17 THEN
    RAISE EXCEPTION 'Expected postgres in the selected PostgreSQL 17 database';
  END IF;
  -- NOINHERIT cannot remove privileges granted to PUBLIC. Require the
  -- unmodified PostgreSQL 17 public schema and reject other writable schemas.
  IF NOT EXISTS (
    SELECT FROM pg_namespace
    WHERE nspname = 'public' AND nspowner = 'pg_database_owner'::regrole
      AND nspacl = '{pg_database_owner=UC/pg_database_owner,=U/pg_database_owner}'::aclitem[]
  ) OR EXISTS (
    SELECT FROM pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a
    WHERE a.grantee = 0 AND a.privilege_type = 'CREATE'
  ) THEN
    RAISE EXCEPTION 'Expected default public schema privileges';
  END IF;
  -- The two templates normally grant PUBLIC only CONNECT. A CREATE grant
  -- on template1 could let either login affect subsequently cloned databases.
  IF EXISTS (SELECT FROM pg_database
             WHERE datname NOT IN ('nce', 'postgres', 'template0', 'template1')
                OR datallowconn <> (datname <> 'template0')
                OR datistemplate <> (datname IN ('template0', 'template1'))
                OR datdba <> 'postgres'::regrole
                OR (datname IN ('nce', 'postgres') AND datacl IS NOT NULL))
     OR EXISTS (SELECT FROM pg_database d CROSS JOIN LATERAL aclexplode(d.datacl) a
                WHERE a.grantee = 0 AND a.privilege_type = 'CREATE')
     OR EXISTS (SELECT FROM pg_tablespace
                WHERE spcname NOT IN ('pg_default', 'pg_global') OR spcacl IS NOT NULL)
     OR EXISTS (SELECT FROM pg_roles WHERE rolname <> 'postgres' AND rolname !~ '^pg_')
     OR EXISTS (SELECT FROM pg_namespace
                WHERE nspname NOT IN ('public', 'pg_catalog', 'information_schema', 'pg_toast'))
     OR EXISTS (SELECT FROM pg_extension WHERE extname <> 'plpgsql')
     OR EXISTS (SELECT FROM pg_class WHERE oid >= first_normal_object_id)
     OR EXISTS (SELECT FROM pg_proc WHERE oid >= first_normal_object_id)
     OR EXISTS (SELECT FROM pg_type WHERE oid >= first_normal_object_id)
     OR EXISTS (SELECT FROM pg_depend WHERE objid >= first_normal_object_id)
     OR EXISTS (SELECT FROM pg_default_acl)
     OR EXISTS (SELECT FROM pg_db_role_setting)
     OR EXISTS (SELECT FROM pg_largeobject_metadata)
     OR EXISTS (SELECT FROM pg_foreign_server)
     OR EXISTS (SELECT FROM pg_publication) THEN
    RAISE EXCEPTION 'Expected an empty rehearsal cluster';
  END IF;
END
$empty$;
