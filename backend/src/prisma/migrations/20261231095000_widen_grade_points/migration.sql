-- Widen both grade columns for the supported 10,000-point assignments.
-- Keeping the scale preserves existing values, including nulls and IELTS bands.
ALTER TABLE "grades"
  ALTER COLUMN "raw_score" TYPE DECIMAL(7, 2),
  ALTER COLUMN "final_score" TYPE DECIMAL(7, 2);
