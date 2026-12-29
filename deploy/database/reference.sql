-- deploy/database/reference.sql — compare two seed runs on an isolated, idle rehearsal.
-- Emit only counts and stable fingerprints. Include complete rows to detect changed values.
BEGIN READ ONLY;
SET LOCAL search_path = pg_catalog;
DO $check$
BEGIN
  IF EXISTS (SELECT FROM public.users)
     OR EXISTS (SELECT FROM public.courses)
     OR EXISTS (SELECT FROM public.assignments)
     OR EXISTS (SELECT FROM public.enrollments)
     OR EXISTS (SELECT FROM public.submissions)
     OR EXISTS (SELECT FROM public.grades) THEN
    RAISE EXCEPTION 'Unexpected application data in the disposable rehearsal';
  END IF;
END
$check$;

-- Fixed release tables only. Do not fingerprint accounts or submissions.
SELECT format(
  'SELECT %L, count(*), encode(sha256(convert_to(
     jsonb_agg(to_jsonb(t) ORDER BY to_jsonb(t))::text, ''UTF8'')), ''hex'')
   FROM public.%I AS t',
  name, name
)
FROM unnest(ARRAY[
  'permissions', 'role_permissions', 'feature_flags', 'feature_flag_roles',
  'navigation_items', 'notification_type_configs', 'dashboard_widget_definitions',
  'file_upload_policies', 'file_upload_allowed_types',
  'ielts_config_versions', 'ielts_assignment_types', 'ielts_completion_formats',
  'ielts_question_options', 'ielts_question_types', 'ielts_sample_timing_options',
  'ielts_speaking_part_types', 'ielts_writing_task_types',
  'cms_page_contents', 'cms_page_revisions', 'cms_page_drafts',
  'cms_sections', 'cms_content_items'
]) AS seed(name)
ORDER BY name
\gexec
ROLLBACK;
