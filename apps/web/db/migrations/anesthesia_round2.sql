-- Anesthesia record, round 2: functions and triggers (db/migrations/anesthesia_round2.sql).
--
-- docs/features/anesthesia/round-2/contract.md (Tables, Functions and triggers). Applied by the
-- anesthesia_round2 migration and, on a fresh install, after the baseline and after
-- demo_spaces.sql and my_cases_round2.sql (scripts/check-migrations.ts POST_BASELINE_FILES).
-- Idempotent. It makes functions and triggers only: it writes no row.
--
--   1. Demo servers: the two new entry tables and a request for anesthesia take their patient's
--      space, like every chart row (demo_space_from_patient, demo_spaces.sql). A line of a
--      request's history takes its request's space, and a line of the drugs sheet's history its
--      row's. The mission-keyed tables (the settings, the sheet's rows) get their space from a
--      visitor's copy and from the routes.
--   2. A case made for a patient closes that patient's open request: a short case always, an
--      operation only when the operation was what was asked for
--      (@firstline/shared/anesthesia caseClosesRequest says the same in code). The trigger
--      fires on new cases only and writes only anesthesia_requests.

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON case_infusion_steps
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON case_handoffs
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON anesthesia_requests
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
--> statement-breakpoint

-- A line of a request's history: its request's space.
CREATE OR REPLACE FUNCTION demo_space_from_anesthesia_request() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT r.demo_space INTO NEW.demo_space FROM anesthesia_requests r WHERE r.id = NEW.request_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_request
  BEFORE INSERT OR UPDATE OF request_id, demo_space ON anesthesia_request_events
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_anesthesia_request();
--> statement-breakpoint

-- A line of the drugs sheet's history: its row's space.
CREATE OR REPLACE FUNCTION demo_space_from_drug_sheet_row() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT s.demo_space INTO NEW.demo_space FROM mission_drug_sheet_rows s WHERE s.id = NEW.row_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_sheet_row
  BEFORE INSERT OR UPDATE OF row_id, demo_space ON mission_drug_sheet_changes
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_drug_sheet_row();
--> statement-breakpoint

-- A new case closes its patient's open request. A request asked after the server received the
-- case is left alone, so a restore that puts an old case back closes nothing.
CREATE OR REPLACE FUNCTION anesthesia_request_close_for_case() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE anesthesia_requests r
  SET closed_at = now(),
      closed_by_id = NEW.created_by_id,
      closed_by_name = NEW.created_by_name,
      close_reason = 'case_made',
      case_id = NEW.id,
      updated_at = now()
  WHERE r.patient_id = NEW.patient_id
    AND r.closed_at IS NULL
    AND r.asked_at <= NEW.received_at
    AND (NEW.kind = 'short' OR r.reason = 'operation');
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER anesthesia_request_closed_by_case
  AFTER INSERT ON surgical_cases
  FOR EACH ROW EXECUTE FUNCTION anesthesia_request_close_for_case();
