-- deploy/rollback/evidence.sql captures one private, ordered rehearsal snapshot.
-- Use psql -XqAt -v ON_ERROR_STOP=1 and discard partial output on failure.
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL search_path = pg_catalog;
SET LOCAL row_security = off;
SET LOCAL timezone = 'UTC';
SET LOCAL datestyle = 'ISO, YMD';
SET LOCAL statement_timeout = '60s';

DO $guard$
BEGIN
  IF current_database() <> 'nce' OR current_user <> 'postgres'
      OR current_setting('server_version_num')::int / 10000 <> 17
      OR pg_is_in_recovery() THEN
    RAISE EXCEPTION 'Require the isolated rehearsal primary';
  END IF;
  -- Empty fixtures would let a broken restore pass without exercising the data.
  IF NOT EXISTS (SELECT FROM public.submissions)
      OR NOT EXISTS (SELECT FROM public.grades)
      OR NOT EXISTS (SELECT FROM public.files) THEN
    RAISE EXCEPTION 'Missing rehearsal evidence';
  END IF;
END
$guard$;

-- Include tombstones, history, object keys and checksums. Do not print payloads.
COPY (
  SELECT kind, id, encode(sha256(convert_to(contents::text, 'UTF8')), 'hex')
  FROM (
    SELECT 'submission' AS kind, s.id, to_jsonb(s) AS contents FROM public.submissions s
    UNION ALL
    SELECT 'grade', g.id, to_jsonb(g) FROM public.grades g
    UNION ALL
    SELECT 'file', f.id, to_jsonb(f) FROM public.files f
  ) records
  ORDER BY kind COLLATE "C", id
) TO STDOUT;
COMMIT;
