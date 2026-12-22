-- A demo visitor's own copy of the made-up patients (docs/features/demo-per-visitor.md, step B).
--
-- On a demo server every visitor gets a "space": their own copies of the seeded patients and
-- charts, and their own accounts (the admin and doctor copies of step A). Every row of such a
-- copy carries the space id in `demo_space`. Rows of the organization itself have NULL: every
-- row on a server that isn't a demo, and on a demo the seeded clinic that the App Store reviewer
-- and other accounts that aren't visitors use.
--
-- The triggers below fill `demo_space` on insert from what the row belongs to (its patient, its
-- Telegram thread, its account), so no code path can forget it and no request can choose it:
--   * a patient takes the space of the account that created it, unless the copy code sets it,
--     and keeps it for good;
--   * a chart row (notes, lists, visits, orders, media, calls, the anesthesia record, care team
--     places and conflicts, Telegram threads) takes its patient's;
--   * Telegram messages, thread participants and follow-ups take their thread's;
--   * admins and user_settings rows take their account's, also when the account's space is set
--     later (a visitor's account made before step B).
-- On an organization's server every lookup finds NULL, so every row stays NULL.
--
-- The chart rule's tables (chart_sync_scope.sql) read the space too: a visitor's accounts hold
-- only charts of their own space, an account that isn't a visitor's only charts without one.
--
-- Applied by migration 0090 and, on a fresh install, right after the baseline and after
-- chart_sync_scope.sql (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.

-- The id of a row's copy in a space: worked out from the space and the original row's id, in
-- the version-5 layout seedId() uses (lib/demo/seed.ts), so a copy is found again from its
-- original (after a reset, when the seed writes the same original ids).
CREATE OR REPLACE FUNCTION demo_copy_id(p_space uuid, p_id uuid) RETURNS uuid
LANGUAGE sql IMMUTABLE AS $$
  SELECT overlay(overlay(md5(p_space::text || ':' || p_id::text) placing '5' from 13 for 1)
                 placing '8' from 17 for 1)::uuid
$$;

-- A patient: the space of the account that created it, unless the insert sets one (the copy).
-- The space never changes afterwards.
CREATE OR REPLACE FUNCTION demo_space_patient() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW.demo_space := OLD.demo_space;
  ELSIF NEW.demo_space IS NULL AND NEW.created_by_id IS NOT NULL THEN
    SELECT u.demo_space INTO NEW.demo_space FROM users u WHERE u.id = NEW.created_by_id;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER space_of_patient
  BEFORE INSERT OR UPDATE OF demo_space ON patients
  FOR EACH ROW EXECUTE FUNCTION demo_space_patient();

-- A chart row: its patient's space.
CREATE OR REPLACE FUNCTION demo_space_from_patient() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.patient_id IS NULL THEN
    NEW.demo_space := NULL;
  ELSE
    SELECT p.demo_space INTO NEW.demo_space FROM patients p WHERE p.id = NEW.patient_id;
  END IF;
  RETURN NEW;
END;
$$;

-- A Telegram message or thread participant: its thread's space.
CREATE OR REPLACE FUNCTION demo_space_from_thread() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT t.demo_space INTO NEW.demo_space FROM telegram_threads t WHERE t.id = NEW.thread_id;
  RETURN NEW;
END;
$$;

-- A follow-up: its Telegram thread's space.
CREATE OR REPLACE FUNCTION demo_space_from_follow_up_thread() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT t.demo_space INTO NEW.demo_space FROM telegram_threads t
  WHERE t.id = NEW.telegram_thread_id;
  RETURN NEW;
END;
$$;

-- An admins or user_settings row: its account's space.
CREATE OR REPLACE FUNCTION demo_space_from_user() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT u.demo_space INTO NEW.demo_space FROM users u WHERE u.id = NEW.user_id;
  RETURN NEW;
END;
$$;

-- An account whose space is set or changed: its admins and user_settings rows follow.
CREATE OR REPLACE FUNCTION demo_space_user_changed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.demo_space IS DISTINCT FROM NEW.demo_space THEN
    UPDATE admins SET demo_space = NEW.demo_space WHERE user_id = NEW.id;
    UPDATE user_settings SET demo_space = NEW.demo_space WHERE user_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER space_of_user_rows
  AFTER UPDATE OF demo_space ON users
  FOR EACH ROW EXECUTE FUNCTION demo_space_user_changed();

-- One trigger per table. The name sorts after note_edits_fill_patient, so a note edit's
-- patient_id is filled before its space is read from it (BEFORE triggers run by name).
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'notes', 'note_edits', 'video_call_sessions', 'med_orders', 'rx_orders', 'rx_order_items',
    'patient_media', 'patient_list_items', 'patient_encounters', 'patient_observations',
    'surgical_cases', 'case_staff', 'case_events', 'case_doses', 'case_fluids', 'case_readings',
    'case_checklist', 'case_controlled_drugs', 'anesthesia_assessments', 'patient_care_team',
    'care_team_conflicts', 'telegram_threads'
  ] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER space_from_patient BEFORE INSERT OR UPDATE OF patient_id, demo_space '
      'ON %I FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['telegram_messages', 'telegram_thread_participants'] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER space_from_thread BEFORE INSERT OR UPDATE OF thread_id, demo_space '
      'ON %I FOR EACH ROW EXECUTE FUNCTION demo_space_from_thread()', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['admins', 'user_settings'] LOOP
    EXECUTE format(
      'CREATE OR REPLACE TRIGGER space_from_user BEFORE INSERT OR UPDATE OF user_id '
      'ON %I FOR EACH ROW EXECUTE FUNCTION demo_space_from_user()', t);
  END LOOP;
END
$$;

CREATE OR REPLACE TRIGGER space_from_thread
  BEFORE INSERT OR UPDATE OF telegram_thread_id, demo_space ON patient_follow_ups
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_follow_up_thread();

-- A thread linked to another patient: its messages, participants and follow-ups follow.
CREATE OR REPLACE FUNCTION demo_space_thread_changed() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.demo_space IS DISTINCT FROM NEW.demo_space THEN
    UPDATE telegram_messages SET demo_space = NEW.demo_space WHERE thread_id = NEW.id;
    UPDATE telegram_thread_participants SET demo_space = NEW.demo_space WHERE thread_id = NEW.id;
    UPDATE patient_follow_ups SET demo_space = NEW.demo_space WHERE telegram_thread_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER space_of_thread_rows
  AFTER UPDATE OF demo_space, patient_id ON telegram_threads
  FOR EACH ROW EXECUTE FUNCTION demo_space_thread_changed();
