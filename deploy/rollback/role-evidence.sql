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
-- pg_restore without --create skips the database owner and its privileges.
-- Use names across clusters and distinguish PUBLIC from any actual role.
COPY (
  SELECT d.datname, pg_get_userbyid(d.datdba), d.datallowconn, d.datconnlimit,
         a.grantee = 0 AS is_public,
         CASE WHEN a.grantee <> 0 THEN pg_get_userbyid(a.grantee) END,
         pg_get_userbyid(a.grantor), a.privilege_type, a.is_grantable
  FROM pg_database d
  CROSS JOIN LATERAL aclexplode(coalesce(d.datacl, acldefault('d', d.datdba))) a
  WHERE d.datname = current_database()
  ORDER BY is_public, pg_get_userbyid(a.grantee) COLLATE "C",
           pg_get_userbyid(a.grantor) COLLATE "C", a.privilege_type COLLATE "C",
           a.is_grantable
) TO STDOUT;
COMMIT;
