-- deploy/recovery/mail-ledger.test.sql tests decisions only, never releasing mail.
-- The independent dispatch ledger is synthetic. IDs here are fixed fixture labels.
\set ON_ERROR_STOP on
BEGIN READ ONLY;
DO $check$
DECLARE mismatches integer;
BEGIN
  WITH held(id, recipient, attempt, expected) AS (VALUES
    ('grade-1','learner-a',1,'do not send'),
    ('reminder-1','learner-b',2,'hold'),
    ('announcement-1','learner-a',2,'review for replacement'),
    ('grade-2','learner-a',1,'hold'),
    ('grade-3','learner-a',2,'hold'),
    ('grade-4','learner-b',1,'hold'),
    ('grade-5','learner-b',1,'hold'),
    ('grade-6','learner-b',1,'hold'),
    ('grade-7','learner-b',1,'hold'),
    ('grade-8','learner-b',1,'hold'),
    ('grade-9','learner-b',1,'hold'),
    ('grade-10','learner-b',1,'hold')
  ), receipts(id, provider_id, recipient, attempt, outcome) AS (VALUES
    ('announcement-1','receipt-a','learner-a',2,'rejected'),
    ('grade-1','receipt-b','learner-a',1,'accepted'),
    -- No receipt for reminder-1. Two conflicting outcomes for grade-2.
    ('grade-2','receipt-c','learner-a',1,'accepted'),
    ('grade-2','receipt-d','learner-a',1,'rejected'),
    -- Wrong attempt, wrong recipient and a reused receipt.
    ('grade-3','receipt-e','learner-a',1,'rejected'),
    ('grade-4','receipt-f','learner-a',1,'rejected'),
    ('grade-5','receipt-g','learner-b',1,'rejected'),
    ('grade-6','receipt-g','learner-b',1,'rejected'),
    ('grade-7',NULL,'learner-b',1,'rejected'),
    ('grade-8','   ','learner-b',1,'rejected'),
    ('grade-9','receipt-h','learner-b',1,'rejected'),
    ('grade-10',E'\treceipt-h','learner-b',1,'rejected')
  ), evidence AS (
    SELECT *, count(*) OVER (PARTITION BY id) AS matches,
           -- Reject whitespace in the join and hold the clean counterpart too.
           count(*) OVER (
             PARTITION BY regexp_replace(provider_id, '[[:space:]]', '', 'g')
           ) AS uses FROM receipts
  ), decisions AS (
    SELECT h.id, h.expected,
      CASE e.outcome WHEN 'accepted' THEN 'do not send'
                     WHEN 'rejected' THEN 'review for replacement'
                     ELSE 'hold' END AS result
    FROM held h LEFT JOIN evidence e ON e.id=h.id
      AND e.recipient=h.recipient AND e.attempt=h.attempt
      AND e.provider_id ~ '^[^[:space:]]+$' AND e.matches=1 AND e.uses=1
  )
  SELECT count(*) INTO mismatches FROM decisions WHERE result IS DISTINCT FROM expected;
  IF mismatches <> 0 THEN RAISE EXCEPTION 'Unexpected synthetic decision'; END IF;
END
$check$;
ROLLBACK;
