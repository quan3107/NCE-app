-- deploy/rollback/database-settings.sql checks the only supported private lab setting.
-- Include role overrides, but never export arbitrary configuration values.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
COPY (
  SELECT CASE WHEN s.setrole = 0 THEN 'database' ELSE 'role:' || r.rolname END,
         CASE WHEN setting = 'nce.bootstrap=rehearsal' THEN setting ELSE 'unsupported' END
  FROM pg_db_role_setting s
  JOIN pg_database d ON d.oid = s.setdatabase
  LEFT JOIN pg_roles r ON r.oid = s.setrole
  CROSS JOIN LATERAL unnest(s.setconfig) setting
  WHERE d.datname = current_database() AND d.datname = 'nce'
  ORDER BY r.rolname COLLATE "C" NULLS FIRST, setting COLLATE "C"
) TO STDOUT;
COMMIT;
