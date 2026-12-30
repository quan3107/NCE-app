-- deploy/rollback/role-evidence.sql records the local cluster contract without password hashes.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL timezone = 'UTC';
COPY (
  SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin,
         rolreplication, rolconnlimit, rolvaliduntil, rolbypassrls, rolconfig
  FROM pg_roles
  ORDER BY rolname COLLATE "C"
) TO STDOUT;
COPY (
  SELECT parent.rolname, child.rolname, author.rolname,
         m.admin_option, m.inherit_option, m.set_option
  FROM pg_auth_members m
  JOIN pg_roles parent ON parent.oid = m.roleid
  JOIN pg_roles child ON child.oid = m.member
  JOIN pg_roles author ON author.oid = m.grantor
  ORDER BY parent.rolname COLLATE "C", child.rolname COLLATE "C", author.rolname COLLATE "C"
) TO STDOUT;
COMMIT;
