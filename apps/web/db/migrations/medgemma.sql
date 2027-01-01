-- MedGemma: the record of suggestions in demo spaces (db/migrations/medgemma.sql).
--
-- docs/features/medgemma/README.md (D8). Applied by the medgemma migration and, on a fresh
-- install, after the baseline and after demo_spaces.sql (scripts/check-migrations.ts
-- POST_BASELINE_FILES). Idempotent. It makes one trigger and writes no row.
--
-- On a demo server a suggestion takes its patient's space, like every chart row
-- (demo_space_from_patient, demo_spaces.sql).

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON medgemma_suggestions
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
