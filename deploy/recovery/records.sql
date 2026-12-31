-- deploy/recovery/records.sql compares every row in the private recovery point.
-- Run within the supplied read-only snapshot. Never publish these fingerprints.
SET LOCAL search_path = pg_catalog;
SET LOCAL timezone = 'UTC';
SET LOCAL datestyle = 'ISO, YMD';
SET LOCAL row_security = off;
COPY (
  WITH records AS (
    SELECT 'account' AS kind, id, to_jsonb(u) AS payload FROM public.users u
    UNION ALL SELECT 'submission', id, to_jsonb(s) FROM public.submissions s
    UNION ALL SELECT 'grade', id, to_jsonb(g) FROM public.grades g
    UNION ALL SELECT 'file', id, to_jsonb(f) FROM public.files f
    UNION ALL SELECT 'assignment', id, to_jsonb(a) FROM public.assignments a
  ), kinds(kind) AS (
    VALUES ('account'), ('submission'), ('grade'), ('file'), ('assignment')
  )
  SELECT kind, count(id) OVER (PARTITION BY kind), id,
         encode(sha256(convert_to(payload::text, 'UTF8')), 'hex')
    FROM kinds LEFT JOIN records USING (kind)
   ORDER BY kind COLLATE "C", id
) TO STDOUT;
