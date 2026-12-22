-- gate: allow-auto-apply — new nullable columns and partial indexes, plus functions and
-- triggers. The UPDATE/DELETE statements are inside functions and act on rows of a demo
-- visitor's space, the chart access tables (sync_scope, patient_access) and nothing else.
--
-- A demo visitor's own copy of the made-up patients (docs/features/demo-per-visitor.md, step B):
-- the demo_space column on the tables a copy writes, the triggers that fill it
-- (demo_spaces.sql), and the chart rule's tables reading it (chart_sync_scope.sql, applied again
-- with the space added). On a server that isn't a demo every new column stays NULL and the
-- chart rule's tables come out the same.
ALTER TABLE "users" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "admins" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patient_media" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "rx_orders" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "note_edits" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "med_orders" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patient_follow_ups" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "telegram_thread_participants" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "telegram_threads" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "telegram_messages" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "care_team_conflicts" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patient_care_team" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "video_call_sessions" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patient_list_items" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "rx_order_items" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "anesthesia_assessments" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_checklist" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_doses" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_events" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_fluids" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_readings" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "case_staff" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "demo_space" uuid;--> statement-breakpoint
CREATE INDEX "users_demo_space_idx" ON "users" USING btree ("demo_space") WHERE "users"."demo_space" is not null;--> statement-breakpoint
CREATE INDEX "patients_demo_space_idx" ON "patients" USING btree ("demo_space") WHERE "patients"."demo_space" is not null;
--> statement-breakpoint
-- Which charts each phone holds (sync rules: apps/powersync-server/config/sync-rules.yaml,
-- tables: db/schema/chartSync.ts, plan: docs/features/chart-access-sync.md).
--
-- The rule is the chart rule (evaluateChartAccess in @firstline/shared/care-team, server side
-- lib/patient/chartAccess.ts):
--   * approved admins and every approved account type except Doctor: every chart
--     (sync_scope.scope = 'all');
--   * an approved Doctor who isn't an admin: the charts of patients whose care team they are on
--     (patient_care_team, or the patient's care_team list by user id or email), whose
--     specialties match theirs, or that they have a running 24-hour look at
--     (chart_access_grants), plus the charts of anesthesia cases they are named on (the case
--     screens read the chart's weight and allergies): one patient_access row each, and
--     sync_scope.scope = 'chart';
--   * accounts not approved (users.authorized is not true): nothing;
--   * demo servers only (demo_spaces.sql, docs/features/demo-per-visitor.md): a visitor's own
--     accounts (users.demo_space set) hold charts of their own space only, by the same rule
--     (an admin or triage copy every chart of the space, reason 'space'), and sync_scope says
--     'chart' for them, so the shared buckets never reach them. Every other account holds
--     charts without a space only. On a server that isn't a demo every space is NULL and
--     nothing changes.
--
-- Triggers keep both tables current on every write to users, admins, patients,
-- patient_care_team, chart_access_grants, surgical_cases and case_staff, so no code path can
-- forget them (a bulk writer may set firstline.chart_access_deferred for its transaction and
-- call chart_access_refresh once at the end instead; only the demo reset and copy do). Looks end by
-- time, which writes nothing: chart_access_sweep() removes the ones whose time is up (the web
-- server calls it every minute, lib/patient/chartSyncSweep.ts).
--
-- Also: note_edits.patient_id, filled from the note, so a chart's edit history can travel
-- with the chart.
--
-- Applied by migration 0088 and, on a fresh install, right after the baseline
-- (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.

CREATE OR REPLACE FUNCTION note_edits_fill_patient() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT n.patient_id INTO NEW.patient_id FROM notes n WHERE n.id = NEW.note_id;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER note_edits_fill_patient
  BEFORE INSERT OR UPDATE OF note_id ON note_edits
  FOR EACH ROW EXECUTE FUNCTION note_edits_fill_patient();

-- A note moved to another patient takes its edit history along.
CREATE OR REPLACE FUNCTION notes_move_edits() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.patient_id IS DISTINCT FROM OLD.patient_id THEN
    UPDATE note_edits SET patient_id = NEW.patient_id WHERE note_id = NEW.id;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER notes_move_edits
  AFTER UPDATE OF patient_id ON notes
  FOR EACH ROW EXECUTE FUNCTION notes_move_edits();

-- 'all', 'chart', or NULL (not approved, or no such user).
CREATE OR REPLACE FUNCTION chart_sync_scope_for(p_user uuid) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN u.authorized IS NOT TRUE THEN NULL
    WHEN u.demo_space IS NOT NULL THEN 'chart'
    WHEN u.account_type::text <> 'Doctor' THEN 'all'
    WHEN EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) THEN 'all'
    ELSE 'chart'
  END
  FROM users u
  WHERE u.id = p_user
$$;

-- The patient_access rows there should be, for one user and/or one patient (NULL = all).
-- Reason: the strongest that applies (space, care_team, specialty, case, then look); w_until is
-- set only for a look. A person and a chart match only within one space (`sp`: the demo space,
-- or the zero id for the organization's own rows and accounts).
CREATE OR REPLACE FUNCTION chart_access_wanted(p_user uuid, p_patient uuid)
RETURNS TABLE (w_user uuid, w_patient uuid, w_reason text, w_until timestamptz)
LANGUAGE sql STABLE AS $$
  WITH doctors AS (
    SELECT u.id, lower(btrim(u.email, E' \t\r\n')) AS email, u.doctor_specialty,
           coalesce(u.demo_space, '00000000-0000-0000-0000-000000000000'::uuid) AS sp
    FROM users u
    WHERE u.authorized IS TRUE
      AND u.account_type::text = 'Doctor'
      AND NOT EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)
      AND (p_user IS NULL OR u.id = p_user)
  ),
  pats AS (
    SELECT p.id, p.specialties, p.care_team,
           coalesce(p.demo_space, '00000000-0000-0000-0000-000000000000'::uuid) AS sp
    FROM patients p
    WHERE p_patient IS NULL OR p.id = p_patient
  ),
  team_rows AS (
    SELECT ct.user_id, ct.patient_id
    FROM patient_care_team ct
    JOIN doctors d ON d.id = ct.user_id
    JOIN pats p ON p.id = ct.patient_id AND p.sp = d.sp
    WHERE ct.removed_at IS NULL
  ),
  team_json AS (
    SELECT p.id AS patient_id, p.sp,
           lower(m ->> 'userId') AS member_id,
           lower(btrim(coalesce(m ->> 'email', m ->> 'userEmail'), E' \t\r\n')) AS member_email
    FROM pats p
    CROSS JOIN LATERAL json_array_elements(
      CASE WHEN json_typeof(p.care_team) = 'array' THEN p.care_team ELSE '[]'::json END
    ) AS m
    WHERE json_typeof(m) = 'object'
  ),
  team_json_match AS (
    SELECT d.id AS user_id, tj.patient_id
    FROM team_json tj JOIN doctors d ON tj.member_id = d.id::text AND tj.sp = d.sp
    UNION
    SELECT d.id AS user_id, tj.patient_id
    FROM team_json tj JOIN doctors d ON tj.member_email = d.email AND tj.sp = d.sp
    WHERE d.email <> ''
  ),
  pat_spec AS (
    SELECT p.id AS patient_id, p.sp, lower(btrim(s, E' \t\r\n')) AS spec
    FROM pats p CROSS JOIN LATERAL unnest(coalesce(p.specialties, '{}'::text[])) AS s
  ),
  doc_spec AS (
    SELECT d.id AS user_id, d.sp, lower(btrim(s, E' \t\r\n')) AS spec
    FROM doctors d CROSS JOIN LATERAL unnest(coalesce(d.doctor_specialty, '{}'::text[])) AS s
    WHERE btrim(s, E' \t\r\n') <> ''
  ),
  spec_match AS (
    SELECT DISTINCT ds.user_id, ps.patient_id
    FROM pat_spec ps JOIN doc_spec ds ON ds.spec = ps.spec AND ds.sp = ps.sp
  ),
  looks AS (
    SELECT g.user_id, g.patient_id, max(g.expires_at) AS until
    FROM chart_access_grants g
    JOIN doctors d ON d.id = g.user_id
    JOIN pats p ON p.id = g.patient_id AND p.sp = d.sp
    WHERE g.revoked_at IS NULL AND g.expires_at > now()
    GROUP BY g.user_id, g.patient_id
  ),
  -- Named on an anesthesia case (its maker, its charting user, its staff): the server lets them
  -- open that case (lib/anesthesia/http.ts mayOpen), and the case screens read the chart's
  -- weight and allergies, so the phone holds the chart's rows. The chart screen itself still
  -- applies the chart rule.
  case_rows AS (
    SELECT c.created_by_id AS user_id, c.patient_id
    FROM surgical_cases c JOIN doctors d ON d.id = c.created_by_id
    JOIN pats p ON p.id = c.patient_id AND p.sp = d.sp
    UNION
    SELECT c.charting_user_id, c.patient_id
    FROM surgical_cases c JOIN doctors d ON d.id = c.charting_user_id
    JOIN pats p ON p.id = c.patient_id AND p.sp = d.sp
    UNION
    SELECT s.user_id, s.patient_id
    FROM case_staff s JOIN doctors d ON d.id = s.user_id
    JOIN pats p ON p.id = s.patient_id AND p.sp = d.sp
    WHERE s.status::text = 'final'
  ),
  -- Demo servers only: a visitor's own admin or triage account holds every chart of the
  -- visitor's space, as admins and triage hold every chart of an organization.
  space_rows AS (
    SELECT u.id AS user_id, p.id AS patient_id
    FROM users u
    JOIN pats p ON p.sp = u.demo_space
    WHERE u.demo_space IS NOT NULL
      AND u.authorized IS TRUE
      AND (u.account_type::text <> 'Doctor' OR EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id))
      AND (p_user IS NULL OR u.id = p_user)
  ),
  everything AS (
    SELECT user_id, patient_id, 0 AS strength, NULL::timestamptz AS until FROM space_rows
    UNION ALL
    SELECT user_id, patient_id, 1, NULL FROM team_rows
    UNION ALL
    SELECT user_id, patient_id, 1, NULL FROM team_json_match
    UNION ALL
    SELECT user_id, patient_id, 2, NULL FROM spec_match
    UNION ALL
    SELECT user_id, patient_id, 3, NULL FROM case_rows
    UNION ALL
    SELECT user_id, patient_id, 4, until FROM looks
  )
  SELECT DISTINCT ON (user_id, patient_id)
    user_id,
    patient_id,
    CASE strength WHEN 0 THEN 'space' WHEN 1 THEN 'care_team' WHEN 2 THEN 'specialty' WHEN 3 THEN 'case' ELSE 'look' END,
    until
  FROM everything
  ORDER BY user_id, patient_id, strength
$$;

-- Bring sync_scope and patient_access in line for one user and/or one patient (NULL = all).
-- Rows that are already right are left alone, so PowerSync sees no change for them.
CREATE OR REPLACE FUNCTION chart_access_refresh(p_user uuid, p_patient uuid) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_patient IS NULL THEN
    DELETE FROM sync_scope s
    WHERE (p_user IS NULL OR s.user_id = p_user)
      AND chart_sync_scope_for(s.user_id) IS NULL;
    INSERT INTO sync_scope (user_id, scope, updated_at)
    SELECT u.id, chart_sync_scope_for(u.id), now()
    FROM users u
    WHERE (p_user IS NULL OR u.id = p_user)
      AND chart_sync_scope_for(u.id) IS NOT NULL
    ON CONFLICT (user_id) DO UPDATE
      SET scope = EXCLUDED.scope, updated_at = now()
      WHERE sync_scope.scope IS DISTINCT FROM EXCLUDED.scope;
  END IF;

  WITH wanted AS MATERIALIZED (SELECT * FROM chart_access_wanted(p_user, p_patient))
  DELETE FROM patient_access pa
  WHERE (p_user IS NULL OR pa.user_id = p_user)
    AND (p_patient IS NULL OR pa.patient_id = p_patient)
    AND NOT EXISTS (
      SELECT 1 FROM wanted w WHERE w.w_user = pa.user_id AND w.w_patient = pa.patient_id
    );

  INSERT INTO patient_access (user_id, patient_id, reason, look_until, updated_at)
  SELECT w.w_user, w.w_patient, w.w_reason, w.w_until, now()
  FROM chart_access_wanted(p_user, p_patient) w
  ON CONFLICT (user_id, patient_id) DO UPDATE
    SET reason = EXCLUDED.reason, look_until = EXCLUDED.look_until, updated_at = now()
    WHERE patient_access.reason IS DISTINCT FROM EXCLUDED.reason
       OR patient_access.look_until IS DISTINCT FROM EXCLUDED.look_until;
END;
$$;

-- Looks whose time is up: recompute those pairs (the chart leaves the phone unless another
-- reason still applies). Returns how many pairs it looked at.
CREATE OR REPLACE FUNCTION chart_access_sweep() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  r record;
  n integer := 0;
BEGIN
  FOR r IN
    SELECT pa.user_id, pa.patient_id FROM patient_access pa
    WHERE pa.look_until IS NOT NULL AND pa.look_until <= now()
  LOOP
    PERFORM chart_access_refresh(r.user_id, r.patient_id);
    n := n + 1;
  END LOOP;
  RETURN n;
END;
$$;

-- Triggers ------------------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION chart_access_on_users() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.authorized IS NOT DISTINCT FROM NEW.authorized
     AND OLD.account_type IS NOT DISTINCT FROM NEW.account_type
     AND OLD.doctor_specialty IS NOT DISTINCT FROM NEW.doctor_specialty
     AND OLD.email IS NOT DISTINCT FROM NEW.email
     AND OLD.demo_space IS NOT DISTINCT FROM NEW.demo_space THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(NEW.id, NULL);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_users
  AFTER INSERT OR UPDATE OF authorized, account_type, doctor_specialty, email, demo_space ON users
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_users();

CREATE OR REPLACE FUNCTION chart_access_on_admins() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM chart_access_refresh(OLD.user_id, NULL);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM chart_access_refresh(NEW.user_id, NULL);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_admins
  AFTER INSERT OR UPDATE OR DELETE ON admins
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_admins();

CREATE OR REPLACE FUNCTION chart_access_on_patients() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  -- json has no equality operator: compare the text.
  IF TG_OP = 'UPDATE'
     AND OLD.specialties IS NOT DISTINCT FROM NEW.specialties
     AND OLD.care_team::text IS NOT DISTINCT FROM NEW.care_team::text THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(NULL, NEW.id);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_patients
  AFTER INSERT OR UPDATE OF specialties, care_team ON patients
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_patients();

-- patient_care_team and chart_access_grants: the (user, patient) pair of the old and new row.
CREATE OR REPLACE FUNCTION chart_access_on_pair() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    PERFORM chart_access_refresh(OLD.user_id, OLD.patient_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    PERFORM chart_access_refresh(NEW.user_id, NEW.patient_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_care_team
  AFTER INSERT OR UPDATE OR DELETE ON patient_care_team
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_pair();

CREATE OR REPLACE TRIGGER chart_access_grants_changed
  AFTER INSERT OR UPDATE OR DELETE ON chart_access_grants
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_pair();

-- Anesthesia cases: the people named on a case (old and new values).
CREATE OR REPLACE FUNCTION chart_access_on_cases() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.patient_id IS NOT DISTINCT FROM NEW.patient_id
     AND OLD.created_by_id IS NOT DISTINCT FROM NEW.created_by_id
     AND OLD.charting_user_id IS NOT DISTINCT FROM NEW.charting_user_id THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    IF OLD.created_by_id IS NOT NULL THEN
      PERFORM chart_access_refresh(OLD.created_by_id, OLD.patient_id);
    END IF;
    IF OLD.charting_user_id IS NOT NULL THEN
      PERFORM chart_access_refresh(OLD.charting_user_id, OLD.patient_id);
    END IF;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW.created_by_id IS NOT NULL THEN
      PERFORM chart_access_refresh(NEW.created_by_id, NEW.patient_id);
    END IF;
    IF NEW.charting_user_id IS NOT NULL THEN
      PERFORM chart_access_refresh(NEW.charting_user_id, NEW.patient_id);
    END IF;
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_cases
  AFTER INSERT OR UPDATE OR DELETE ON surgical_cases
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_cases();

CREATE OR REPLACE FUNCTION chart_access_on_case_staff() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.user_id IS NOT NULL THEN
    PERFORM chart_access_refresh(OLD.user_id, OLD.patient_id);
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND NEW.user_id IS NOT NULL THEN
    PERFORM chart_access_refresh(NEW.user_id, NEW.patient_id);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_case_staff
  AFTER INSERT OR UPDATE OR DELETE ON case_staff
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_case_staff();

-- Fill both tables from what is there now (a no-op when they are already right).
SELECT chart_access_refresh(NULL, NULL);
--> statement-breakpoint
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
