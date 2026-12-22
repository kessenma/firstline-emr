-- gate: allow-auto-apply — functions and triggers replaced; no table, column, index or type is
-- touched. The DELETE and UPDATE statements are inside functions. The two calls it makes write a
-- row only where a specialty row or a row of the chart rule's two tables is not what it should
-- be, which on a database the copy has kept in step is nowhere.
--
-- The chart rule on the specialty tables (docs/features/specialties-and-demo-entry, D23 and
-- phase G4). Which charts a phone holds is worked out from user_specialties and
-- patient_specialties instead of the two columns of names, and "is this a clinician" is asked
-- of two functions that know the stored words. Every account holds the charts it held.
--   1. account_words.sql: the two functions.
--   2. The copy's two functions that write the rows (specialties.sql): new rows first, then
--      the ones no longer named.
--   3. The rows are made equal to the names (they are already; this writes nothing then).
--   4. chart_sync_scope.sql: the rule reads the rows, its triggers sit on the two tables of
--      rows, and its last line brings its own two tables in line (nothing to do when the rule
--      gives what it gave).
-- The stored account words, for SQL. The only live SQL file that spells them (TypeScript's one
-- place is packages/shared/src/user/accountTypes.ts; plan:
-- docs/features/specialties-and-demo-entry, "The one risk" and D23).
--
-- Callers hand over the stored word as text (users.account_type::text), so a word the enum does
-- not have yet is compared like any other and never refused as an enum value.
--   * account_is_clinician: true for 'Doctor', and for 'Clinician', the word the same accounts
--     are stored under after the rename.
--   * account_gets_every_chart: true for an admin, and for 'Triage'.
-- A word neither function knows gets nothing: not a clinician's charts and not every chart.
--
-- STABLE, not IMMUTABLE: the answer for a word changes when a release changes the words (the
-- rename, and later the end of 'Doctor'). So nothing stored may be built on it: no index, no
-- generated column, no constraint (lib/specialties/chartRule.db.test.ts looks). A function this
-- simple is planned as if its body stood in the caller, so the chart rule pays nothing for it.
--
-- Applied by the migration that put the chart rule on the specialty tables and, on a fresh
-- install, right after the baseline and before chart_sync_scope.sql
-- (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.

CREATE OR REPLACE FUNCTION account_is_clinician(p_account_type text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(p_account_type IN ('Doctor', 'Clinician'), false)
$$;

CREATE OR REPLACE FUNCTION account_gets_every_chart(p_account_type text, p_is_admin boolean)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(p_is_admin, false) OR coalesce(p_account_type = 'Triage', false)
$$;
--> statement-breakpoint
-- Rule 1 for one person. Answers how many rows of user_specialties it wrote.
CREATE OR REPLACE FUNCTION "specialties_set_user_rows"(uid uuid, names text[])
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  written integer := 0;
  n integer;
BEGIN
  PERFORM specialties_keep_unmatched(names);
  -- New rows first, then the ones no longer named: the chart rule looks after each of the two
  -- statements (chart_sync_scope.sql), and this way it never sees the person without a
  -- specialty they keep.
  INSERT INTO user_specialties ("user_id", "specialty_id", "position")
  SELECT uid, m.specialty_id, m.pos FROM specialty_ids(names) m
  ON CONFLICT ("user_id", "specialty_id") DO UPDATE SET "position" = EXCLUDED."position"
    WHERE user_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  DELETE FROM user_specialties us
   WHERE us.user_id = uid
     AND NOT EXISTS (SELECT 1 FROM specialty_ids(names) m WHERE m.specialty_id = us.specialty_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN written + n;
END;
$$;
--> statement-breakpoint

-- Rule 1 for one patient. Answers how many rows of patient_specialties it wrote.
CREATE OR REPLACE FUNCTION "specialties_set_patient_rows"(pid uuid, names text[])
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  written integer := 0;
  n integer;
BEGIN
  PERFORM specialties_keep_unmatched(names);
  -- New rows first, then the ones no longer named: the chart rule looks after each of the two
  -- statements (chart_sync_scope.sql), and this way it never sees the patient without a
  -- specialty they keep.
  INSERT INTO patient_specialties ("patient_id", "specialty_id", "position")
  SELECT pid, m.specialty_id, m.pos FROM specialty_ids(names) m
  ON CONFLICT ("patient_id", "specialty_id") DO UPDATE SET "position" = EXCLUDED."position"
    WHERE patient_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  DELETE FROM patient_specialties ps
   WHERE ps.patient_id = pid
     AND NOT EXISTS (SELECT 1 FROM specialty_ids(names) m WHERE m.specialty_id = ps.specialty_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN written + n;
END;
$$;
--> statement-breakpoint
-- The rows as the names say, before the rule reads them. Writes only rows that differ.
SELECT "specialties_rebuild_holdings"();
--> statement-breakpoint
-- Which charts each phone holds (sync rules: apps/powersync-server/config/sync-rules.yaml,
-- tables: db/schema/chartSync.ts, plan: docs/features/chart-access-sync.md).
--
-- The rule is the chart rule (evaluateChartAccess in @firstline/shared/care-team, server side
-- lib/patient/chartAccess.ts):
--   * approved admins and approved triage accounts: every chart (sync_scope.scope = 'all');
--   * an approved clinician who isn't an admin: the charts of patients whose care team they are
--     on (patient_care_team, or the patient's care_team list by user id or email), who hold a
--     specialty they hold (user_specialties, patient_specialties), or that they have a running
--     24-hour look at (chart_access_grants), plus the charts of anesthesia cases they are named
--     on (the case screens read the chart's weight and allergies): one patient_access row each,
--     and sync_scope.scope = 'chart';
--   * accounts not approved (users.authorized is not true): nothing;
--   * an approved account whose type is neither (account_words.sql knows the words): no chart;
--   * demo servers only (demo_spaces.sql, docs/features/demo-per-visitor.md): a visitor's own
--     accounts (users.demo_space set) hold charts of their own space only, by the same rule
--     (an admin or triage copy every chart of the space, reason 'space'), and sync_scope says
--     'chart' for them, so the shared buckets never reach them. Every other account holds
--     charts without a space only. On a server that isn't a demo every space is NULL and
--     nothing changes.
--
-- Triggers keep both tables current on every write to users, admins, patients,
-- user_specialties, patient_specialties, patient_care_team, chart_access_grants, surgical_cases
-- and case_staff, so no code path can forget them (a bulk writer may set
-- firstline.chart_access_deferred for its transaction and call chart_access_refresh once at the
-- end instead; only the demo reset and copy do). Looks end by time, which writes nothing:
-- chart_access_sweep() removes the ones whose time is up (the web server calls it every minute,
-- lib/patient/chartSyncSweep.ts).
--
-- Also: note_edits.patient_id, filled from the note, so a chart's edit history can travel
-- with the chart.
--
-- Applied by migration 0088 (and again, changed, by later ones) and, on a fresh install, right
-- after the baseline and after account_words.sql (scripts/check-migrations.ts
-- POST_BASELINE_FILES). Idempotent.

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
    WHEN account_gets_every_chart(
           u.account_type::text, EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)
         ) THEN 'all'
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
    SELECT u.id, lower(btrim(u.email, E' \t\r\n')) AS email,
           coalesce(u.demo_space, '00000000-0000-0000-0000-000000000000'::uuid) AS sp
    FROM users u
    WHERE u.authorized IS TRUE
      AND account_is_clinician(u.account_type::text)
      AND NOT EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)
      AND (p_user IS NULL OR u.id = p_user)
  ),
  pats AS (
    SELECT p.id, p.care_team,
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
  -- What each holds (specialties.sql keeps the rows equal to the names on the person and the
  -- patient: one row per name, compared without case and outer white space, none for a blank).
  pat_spec AS (
    SELECT p.id AS patient_id, p.sp, ps.specialty_id AS spec
    FROM pats p JOIN patient_specialties ps ON ps.patient_id = p.id
  ),
  doc_spec AS (
    SELECT d.id AS user_id, d.sp, us.specialty_id AS spec
    FROM doctors d JOIN user_specialties us ON us.user_id = d.id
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
      AND account_gets_every_chart(
            u.account_type::text, EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)
          )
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
     AND OLD.email IS NOT DISTINCT FROM NEW.email
     AND OLD.demo_space IS NOT DISTINCT FROM NEW.demo_space THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(NEW.id, NULL);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_users
  AFTER INSERT OR UPDATE OF authorized, account_type, email, demo_space ON users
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
     AND OLD.care_team::text IS NOT DISTINCT FROM NEW.care_team::text THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(NULL, NEW.id);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_patients
  AFTER INSERT OR UPDATE OF care_team ON patients
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_patients();

-- user_specialties and patient_specialties: what a person or a patient holds changed. One
-- pass per person or patient a statement wrote rows of, however many rows. Until the two name
-- columns are gone the rows are written by the copy in specialties.sql, inside the statement
-- that wrote the names (new rows first, then the ones no longer named), so both tables are
-- right when that statement ends. A row's place in the order and its space change no chart.
CREATE OR REPLACE FUNCTION chart_access_on_user_specialties() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  r record;
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  FOR r IN SELECT DISTINCT c.user_id FROM changed c LOOP
    PERFORM chart_access_refresh(r.user_id, NULL);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_user_specialties_added
  AFTER INSERT ON user_specialties
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION chart_access_on_user_specialties();

CREATE OR REPLACE TRIGGER chart_access_user_specialties_removed
  AFTER DELETE ON user_specialties
  REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION chart_access_on_user_specialties();

-- A row given to another person or another specialty (nothing does this today).
CREATE OR REPLACE FUNCTION chart_access_on_user_specialties_moved() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(OLD.user_id, NULL);
  PERFORM chart_access_refresh(NEW.user_id, NULL);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_user_specialties_moved
  AFTER UPDATE ON user_specialties
  FOR EACH ROW
  WHEN (OLD.user_id IS DISTINCT FROM NEW.user_id OR OLD.specialty_id IS DISTINCT FROM NEW.specialty_id)
  EXECUTE FUNCTION chart_access_on_user_specialties_moved();

CREATE OR REPLACE FUNCTION chart_access_on_patient_specialties() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  r record;
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  FOR r IN SELECT DISTINCT c.patient_id FROM changed c LOOP
    PERFORM chart_access_refresh(NULL, r.patient_id);
  END LOOP;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_patient_specialties_added
  AFTER INSERT ON patient_specialties
  REFERENCING NEW TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION chart_access_on_patient_specialties();

CREATE OR REPLACE TRIGGER chart_access_patient_specialties_removed
  AFTER DELETE ON patient_specialties
  REFERENCING OLD TABLE AS changed
  FOR EACH STATEMENT EXECUTE FUNCTION chart_access_on_patient_specialties();

-- A row given to another patient or another specialty (nothing does this today).
CREATE OR REPLACE FUNCTION chart_access_on_patient_specialties_moved() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(NULL, OLD.patient_id);
  PERFORM chart_access_refresh(NULL, NEW.patient_id);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_patient_specialties_moved
  AFTER UPDATE ON patient_specialties
  FOR EACH ROW
  WHEN (OLD.patient_id IS DISTINCT FROM NEW.patient_id OR OLD.specialty_id IS DISTINCT FROM NEW.specialty_id)
  EXECUTE FUNCTION chart_access_on_patient_specialties_moved();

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
