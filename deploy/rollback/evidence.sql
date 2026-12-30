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
  IF NOT EXISTS (
        SELECT FROM public.submissions s
        JOIN public.grades g ON g.submission_id = s.id
        WHERE s.submitted_at IS NOT NULL AND s."deletedAt" IS NULL
          AND g."deletedAt" IS NULL AND g.graded_at IS NOT NULL
      )
      OR NOT EXISTS (
        SELECT FROM public.nce_exercise_attempts a
        JOIN public.nce_course_lesson_assignments c USING (course_id, lesson_id)
        JOIN public.nce_lesson_progress p USING (course_id, lesson_id, student_id)
        WHERE a.status = 'submitted' AND a.submitted_at IS NOT NULL
          AND a.score IS NOT NULL
      )
      OR NOT EXISTS (
        SELECT FROM public.assignments a
        CROSS JOIN LATERAL jsonb_array_elements(
          CASE WHEN jsonb_typeof(a.assignment_config->'sections') = 'array'
               THEN a.assignment_config->'sections' ELSE '[]'::jsonb END
        ) section
        JOIN public.files f ON f.id::text = section->>'audioFileId'
        WHERE a.type = 'listening' AND a.published_at IS NOT NULL
          AND a."deletedAt" IS NULL AND f."deletedAt" IS NULL
      )
      OR NOT EXISTS (
        SELECT FROM public.nce_lessons l
        JOIN public.nce_exercises e ON e.lesson_id = l.id
        WHERE l.status = 'published' AND l.deleted_at IS NULL
          AND e.content->>'audioKey' LIKE 'nce/rehearsal/%.ogg'
          AND l.media_json->'audio' @> jsonb_build_array(
            jsonb_build_object('objectKey', e.content->>'audioKey')
          )
      ) THEN
    RAISE EXCEPTION 'Missing rehearsal evidence';
  END IF;
END
$guard$;

-- Include tombstones, history, object keys and checksums. Do not print payloads.
COPY (
  SELECT kind, id, encode(sha256(convert_to(contents::text, 'UTF8')), 'hex')
  FROM (
    SELECT 'assignment' AS kind, a.id, to_jsonb(a) AS contents FROM public.assignments a
    UNION ALL
    SELECT 'submission', s.id, to_jsonb(s) FROM public.submissions s
    UNION ALL
    SELECT 'grade', g.id, to_jsonb(g) FROM public.grades g
    UNION ALL
    SELECT 'file', f.id, to_jsonb(f) FROM public.files f
    UNION ALL
    SELECT 'lesson', l.id, to_jsonb(l) FROM public.nce_lessons l
    UNION ALL
    SELECT 'exercise', e.id, to_jsonb(e) FROM public.nce_exercises e
    UNION ALL
    SELECT 'attempt', a.id, to_jsonb(a) FROM public.nce_exercise_attempts a
    UNION ALL
    SELECT 'progress', p.id, to_jsonb(p) FROM public.nce_lesson_progress p
    UNION ALL
    SELECT 'course_lesson', c.id, to_jsonb(c) FROM public.nce_course_lesson_assignments c
  ) records
  ORDER BY kind COLLATE "C", id
) TO STDOUT;
COMMIT;
