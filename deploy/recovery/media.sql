-- deploy/recovery/media.sql emits a private inventory of accepted files, including tombstones.
-- Redirect psql -XqAt output to a protected file. Keep all object keys private.
SELECT coalesce(jsonb_agg(jsonb_build_object(
  'id',id,'owner',owner_user_id,'bucket',bucket,'key',key,
  'size',size,'mime',mime,'sha256',checksum,'deleted',"deletedAt" IS NOT NULL
) ORDER BY id), '[]'::jsonb)
FROM public.files;
