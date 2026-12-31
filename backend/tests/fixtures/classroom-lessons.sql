-- backend/tests/fixtures/classroom-lessons.sql extends a fresh demo seed
-- for cross-course isolation and ordered multi-blank persistence checks.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('test.lesson_target', :'HOST' || ':' || :'PORT' || '/' || :'DBNAME', true);
DO $fixture$
DECLARE
  first_lesson uuid;
  second_lesson uuid;
  comparison_course uuid;
  changed integer;
BEGIN
  IF current_database() <> 'nce_test' OR current_user <> 'postgres'
     OR current_setting('test.lesson_target') <> '127.0.0.1:5432/nce_test'
     OR EXISTS (SELECT 1 FROM nce_lesson_progress)
     OR EXISTS (SELECT 1 FROM nce_exercise_attempts) THEN
    RAISE EXCEPTION 'Expected a fresh disposable CI classroom';
  END IF;

  SELECT id INTO STRICT first_lesson FROM nce_lessons WHERE title = 'Excuse Me!';
  SELECT id INTO STRICT second_lesson FROM nce_lessons WHERE title = 'Is This Your...?';
  SELECT id INTO STRICT comparison_course FROM courses WHERE title = 'IELTS Academic Writing Bootcamp';

  INSERT INTO nce_course_lesson_assignments (course_id, lesson_id, sequence)
    VALUES (comparison_course, first_lesson, 1);
  UPDATE nce_exercises
    SET prompt = 'Fill both gaps.',
        content = '{"blanks":["___","___"],"sentence":"___ this your ___?"}',
        answer_key = '{"blanks":["Is","coat"]}',
        scoring_config = '{"maxScore":2,"pointsPerBlank":1}'
    WHERE lesson_id = second_lesson AND exercise_type = 'gap_fill'
      AND content->'blanks' = '["___"]'::jsonb;
  GET DIAGNOSTICS changed = ROW_COUNT;
  IF changed <> 1 THEN RAISE EXCEPTION 'Expected one original gap fill'; END IF;
END
$fixture$;
COMMIT;
