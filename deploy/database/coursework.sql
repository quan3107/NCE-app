-- deploy/database/coursework.sql verifies the private synthetic class immediately
-- after initialization. Fail without printing addresses, answers or submissions.
DO $probe$
BEGIN
  IF (SELECT count(*) FROM public.courses) <> 2
    OR (SELECT count(*) FROM public.enrollments) <> 5
    OR (SELECT count(*) FROM public.assignments) <> 2
    OR (SELECT count(*) FROM public.submissions) <> 2
    OR (SELECT count(*) FROM public.grades) <> 2 THEN
    RAISE EXCEPTION 'Unexpected fixture counts';
  END IF;

  IF (SELECT count(DISTINCT s.student_id)
      FROM public.grades g
      JOIN public.submissions s ON g.submission_id = s.id
      JOIN public.assignments a ON s.assignment_id = a.id
      JOIN public.courses c ON a.course_id = c.id
      JOIN public.users t ON c.owner_teacher_id = t.id AND g.grader_id = t.id
      JOIN public.enrollments e ON e.user_id = s.student_id AND e.course_id = c.id
      JOIN public.users u ON u.id = e.user_id
      WHERE t.role = 'teacher' AND u.role = 'student' AND e.role_in_course = 'student'
        AND a.type = 'text' AND s.status = 'graded'
        AND t."createdAt" <= c."createdAt" AND u."createdAt" <= e."createdAt"
        AND e."createdAt" <= a.published_at
        AND a.published_at < s.submitted_at AND s.submitted_at < a.due_at
        AND a.due_at < g.graded_at AND g.graded_at < now()
        AND g.final_score BETWEEN 0 AND (a.assignment_config->>'maxScore')::int
        AND length(s.payload->>'content') > 0) <> 2 THEN
    RAISE EXCEPTION 'Missing historical coursework';
  END IF;

  IF (SELECT count(*)
      FROM public.assignments a
      JOIN public.enrollments e ON e.course_id = a.course_id
      WHERE a.type = 'listening' AND a.published_at IS NULL
        AND a.assignment_config #> '{sections,0,audioFileId}' = 'null'::jsonb
        AND e.role_in_course = 'student') <> 1 THEN
    RAISE EXCEPTION 'Expected a private listening draft with one learner';
  END IF;
END
$probe$;
