-- backend/tests/fixtures/classroom-grades.sql adds a historical text
-- assignment with a linked rubric. Current generic authoring permits
-- only version and maxScore. This fixture exercises the legacy reader.
\set ON_ERROR_STOP on
BEGIN;
SELECT set_config('test.grade_target', :'HOST' || ':' || :'PORT' || '/' || :'DBNAME', true);
DO $fixture$
DECLARE
  course uuid;
  rubric uuid := gen_random_uuid();
BEGIN
  IF current_database() <> 'nce_test' OR current_user <> 'postgres'
     OR current_setting('test.grade_target') <> '127.0.0.1:5432/nce_test'
     OR EXISTS (SELECT 1 FROM assignments WHERE title = 'Classroom rubric example') THEN
    RAISE EXCEPTION 'Expected a fresh disposable CI classroom';
  END IF;
  SELECT c.id INTO STRICT course FROM courses c
    JOIN users u ON u.id = c.owner_teacher_id
    WHERE c.title = 'IELTS Academic Writing Bootcamp' AND u.email = 'sarah.tutor@ielts.local';
  INSERT INTO rubrics (id, course_id, name, criteria, "updatedAt") VALUES (
    rubric, course, 'Classroom paragraph', '[
      {"criterion":"Evidence","weight":1,"levels":[{"label":"Good","points":8},{"label":"Full","points":10}]},
      {"criterion":"Organization","weight":1,"levels":[{"label":"Good","points":7},{"label":"Full","points":10}]}
    ]', now());
  INSERT INTO assignments (id, course_id, title, type, due_at, published_at, assignment_config, "updatedAt")
    VALUES (gen_random_uuid(), course, 'Classroom rubric example', 'text', now() + interval '2 days',
            now(), jsonb_build_object('version', 1, 'maxScore', 20, 'rubricId', rubric), now());
END
$fixture$;
COMMIT;
