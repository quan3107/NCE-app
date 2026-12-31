-- deploy/recovery/reminder-replay.test.sql verifies a fresh minute poll
-- against the restored schema without touching any real notification.
\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE restored_mail (LIKE public.notifications INCLUDING ALL) ON COMMIT DROP;
CREATE TEMP TABLE history ON COMMIT DROP AS
  SELECT gen_random_uuid() AS student, state::text AS outcome,
         gen_random_uuid() AS assignment, now() + interval '1 hour' AS due
    FROM (VALUES ('sent'), ('delivery_unknown')) AS recipients(state);

-- Match the UTC millisecond precision used in deadlineReminders.ts.
CREATE TEMP VIEW occurrences AS
  SELECT student, outcome,
         assignment::text || ':' ||
         to_char(due AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') ||
         ':' || student::text || ':email' AS key
    FROM history WHERE now() < due AND due <= now() + interval '24 hours';

DO $check$
DECLARE
  expected integer;
  inserted integer;
BEGIN
  FOREACH expected IN ARRAY ARRAY[2,0] LOOP
    IF EXISTS (SELECT FROM restored_mail WHERE status IN ('queued','sending'))
       OR (SELECT count(*) FROM occurrences o WHERE NOT EXISTS (
          SELECT FROM restored_mail n WHERE n.reminder_key=o.key AND n.user_id=o.student
            AND n.type='due_soon' AND n.channel='email' AND n.status::text=o.outcome
       )) <> expected
    THEN RAISE EXCEPTION 'Unexpected missing reminder keys or nonempty queue'; END IF;

    -- Same conflict handling as createMany with skipDuplicates.
    INSERT INTO restored_mail (id,user_id,type,channel,status,reminder_key,payload,"updatedAt")
      SELECT gen_random_uuid(),student,'due_soon','email','queued',key,'{}',now()
        FROM occurrences ON CONFLICT DO NOTHING;
    GET DIAGNOSTICS inserted = ROW_COUNT;
    IF inserted <> expected THEN RAISE EXCEPTION 'Unexpected reminder replay'; END IF;

    IF expected = 2 THEN
      DELETE FROM restored_mail;
      INSERT INTO restored_mail (id,user_id,type,channel,status,reminder_key,payload,"updatedAt")
        SELECT gen_random_uuid(),student,'due_soon','email',outcome::"NotificationStatus",key,'{}',now()
          FROM occurrences;
    END IF;
  END LOOP;
END
$check$;
ROLLBACK;
