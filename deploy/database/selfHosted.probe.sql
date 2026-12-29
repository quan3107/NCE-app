-- deploy/database/selfHosted.probe.sql — supplement both Prisma probes on plain PostgreSQL.
-- Check local role attributes and the access paths a managed advisor would inspect.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;

DO $probe$
BEGIN
  IF current_user <> 'postgres' OR session_user <> 'postgres'
     OR current_database() <> 'nce'
     OR current_setting('server_version_num')::int / 10000 <> 17 THEN
    RAISE EXCEPTION 'Expected postgres on PostgreSQL 17 database nce';
  END IF;
  IF EXISTS (SELECT FROM pg_extension WHERE extname = 'pg_graphql') THEN
    RAISE EXCEPTION 'pg_graphql must be absent';
  END IF;

  IF EXISTS (
    SELECT FROM (VALUES
      ('anon'), ('authenticated'), ('authenticator'), ('service_role'),
      ('nce_app_anon'), ('nce_app_authenticated'), ('nce_runtime'), ('nce_job_runner')
    ) expected(name)
    LEFT JOIN pg_roles r ON r.rolname = expected.name
    WHERE r.oid IS NULL OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication
       OR rolbypassrls <> (rolname = 'service_role')
       OR rolcanlogin <> (rolname IN ('nce_runtime', 'nce_job_runner'))
       OR rolinherit <> (rolname NOT IN ('nce_runtime', 'nce_job_runner'))
       OR has_database_privilege(r.oid, current_database(), 'CREATE')
       OR has_schema_privilege(r.oid, 'public', 'CREATE')
  ) THEN
    RAISE EXCEPTION 'Unexpected role attributes or creation privilege';
  END IF;

  -- PUBLIC can have CONNECT too. Require the direct grants from bootstrap.
  IF EXISTS (
    SELECT FROM pg_database d CROSS JOIN pg_roles r
    WHERE d.datname = current_database() AND r.rolname IN ('nce_runtime', 'nce_job_runner')
      AND NOT EXISTS (
        SELECT FROM aclexplode(d.datacl) a
        WHERE a.grantee = r.oid AND a.privilege_type = 'CONNECT'
      )
  ) THEN
    RAISE EXCEPTION 'Restricted login lacks explicit CONNECT';
  END IF;

  -- runtimeRoleBoundary already checks all three runtime grants and their grantor.
  -- Request roles inherit only their respective browser policies.
  IF EXISTS (
    SELECT FROM (VALUES ('nce_app_anon', 'anon'), ('nce_app_authenticated', 'authenticated'))
      expected(child, parent)
    LEFT JOIN pg_auth_members m ON m.member = expected.child::regrole
    WHERE m.roleid IS DISTINCT FROM expected.parent::regrole
       OR m.grantor <> 'postgres'::regrole OR m.admin_option
       OR NOT m.inherit_option OR m.set_option
  ) THEN
    RAISE EXCEPTION 'Unexpected request role membership';
  END IF;

  IF EXISTS (
    SELECT FROM pg_auth_members m
    JOIN pg_roles member_role ON member_role.oid = m.member
    WHERE member_role.rolname IN (
      'anon', 'authenticated', 'authenticator', 'service_role', 'nce_job_runner'
    )
  ) THEN
    RAISE EXCEPTION 'Unexpected membership for a standalone role';
  END IF;

  -- SET ROLE can cross the boundary even when the login has no direct grant.
  IF EXISTS (
    SELECT FROM pg_roles r
    WHERE r.rolname IN ('nce_runtime', 'nce_app_anon', 'nce_app_authenticated',
                        'service_role', 'anon', 'authenticated', 'authenticator')
      AND (has_schema_privilege(r.oid, 'pgboss', 'USAGE,CREATE') OR EXISTS (
        SELECT FROM pg_class c
        WHERE c.relnamespace = 'pgboss'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
          AND (has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
               OR has_table_privilege(r.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN'))
      ))
  ) THEN
    RAISE EXCEPTION 'Unexpected application access to the queue schema';
  END IF;

  IF NOT has_schema_privilege('nce_job_runner', 'pgboss', 'USAGE')
     OR has_schema_privilege('nce_job_runner', 'pgboss', 'CREATE,USAGE WITH GRANT OPTION')
     OR to_regclass('pgboss.job') IS NULL THEN
    RAISE EXCEPTION 'Unexpected worker schema access or missing job table';
  END IF;

  -- The migration grants only DML on each queue table, including partitions.
  IF EXISTS (
    SELECT FROM pg_class c
    WHERE c.relnamespace = 'pgboss'::regnamespace AND c.relkind IN ('r', 'p')
      AND (
        EXISTS (
          SELECT FROM unnest(ARRAY['SELECT', 'INSERT', 'UPDATE', 'DELETE']) AS need(privilege)
          WHERE NOT has_table_privilege('nce_job_runner', c.oid, need.privilege)
        )
        OR has_table_privilege('nce_job_runner', c.oid,
          'TRUNCATE,TRIGGER,REFERENCES,MAINTAIN,DELETE WITH GRANT OPTION')
        OR has_any_column_privilege('nce_job_runner', c.oid,
          'REFERENCES,SELECT WITH GRANT OPTION,INSERT WITH GRANT OPTION,UPDATE WITH GRANT OPTION')
      )
  ) THEN
    RAISE EXCEPTION 'Unexpected worker privileges on queue tables';
  END IF;

  IF EXISTS (
    SELECT FROM pg_proc p
    WHERE (p.pronamespace = 'pgboss'::regnamespace
           AND (NOT has_function_privilege('nce_job_runner', p.oid, 'EXECUTE')
                OR has_function_privilege('nce_job_runner', p.oid, 'EXECUTE WITH GRANT OPTION')))
       OR (p.pronamespace = 'public'::regnamespace AND p.prosecdef
           AND has_function_privilege('nce_job_runner', p.oid, 'EXECUTE'))
  ) THEN
    RAISE EXCEPTION 'Unexpected worker function privileges';
  END IF;

  IF EXISTS (
    SELECT FROM pg_roles r
    WHERE r.rolname IN ('nce_runtime', 'nce_job_runner')
      AND (has_schema_privilege(r.oid, 'app', 'USAGE,CREATE') OR EXISTS (
        SELECT FROM pg_proc p
        WHERE p.pronamespace = 'app'::regnamespace
          AND has_function_privilege(r.oid, p.oid, 'EXECUTE')
      ))
  ) THEN
    RAISE EXCEPTION 'Unexpected direct access to application functions';
  END IF;

  IF EXISTS (
    SELECT FROM pg_class c CROSS JOIN pg_roles r
    WHERE r.rolname IN ('nce_runtime', 'nce_job_runner')
      AND c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm')
      AND (has_any_column_privilege(r.oid, c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')
           OR has_table_privilege(r.oid, c.oid, 'DELETE,TRUNCATE,TRIGGER,MAINTAIN'))
  ) THEN
    RAISE EXCEPTION 'Unexpected direct login privileges';
  END IF;

  -- Owners can bypass RLS or change grants. Check installed objects directly,
  -- independent of which account runs this probe.
  IF EXISTS (
    SELECT FROM pg_database WHERE datname = current_database() AND datdba <> 'postgres'::regrole
  ) OR EXISTS (
    SELECT FROM pg_namespace
    WHERE (nspname IN ('app', 'pgboss') AND nspowner <> 'postgres'::regrole)
       OR (nspname = 'public' AND nspowner <> 'pg_database_owner'::regrole)
  ) OR EXISTS (
    SELECT FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('public', 'app', 'pgboss') AND c.relowner <> 'postgres'::regrole
  ) OR EXISTS (
    SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname IN ('public', 'app', 'pgboss') AND p.proowner <> 'postgres'::regrole
  ) THEN
    RAISE EXCEPTION 'Unexpected database, schema, relation or routine owner';
  END IF;

  IF EXISTS (
    SELECT FROM pg_class
    WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r', 'p')
      AND NOT relrowsecurity
  ) THEN
    RAISE EXCEPTION 'A public table lacks row-level security';
  END IF;
END
$probe$;

-- Review plans without executing the queries or reading student records.
-- The readiness reader uses the anonymous backend role.
SET LOCAL ROLE nce_app_anon;
EXPLAIN (COSTS OFF) SELECT version FROM public.ielts_config_versions
WHERE is_active ORDER BY version DESC LIMIT 1;
-- Match the batch selection in src/jobs/notificationDelivery.ts.
SET LOCAL ROLE service_role;
EXPLAIN (COSTS OFF) SELECT n.*, u.email, u.full_name, u.role
FROM public.notifications n JOIN public.users u ON u.id = n.user_id
WHERE n.status = 'queued' AND n."deletedAt" IS NULL
  AND (n.next_attempt_at IS NULL OR n.next_attempt_at <= now())
ORDER BY n."createdAt" ASC LIMIT 50;
ROLLBACK;
