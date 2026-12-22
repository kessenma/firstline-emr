-- gate: allow-auto-apply — new tables only, plus a fill of the new note_edits.patient_id column
-- from notes. The DELETE/UPDATE statements are inside functions and act on the new tables (and
-- that column) only.
--
-- Which charts each phone holds: sync_scope and patient_access, kept current by triggers
-- (chart_sync_scope.sql below, the same file a fresh install applies after the baseline).
CREATE TABLE "patient_access" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"reason" varchar(16) NOT NULL,
	"look_until" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_scope" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"scope" varchar(8) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "note_edits" ADD COLUMN "patient_id" uuid;--> statement-breakpoint
ALTER TABLE "patient_access" ADD CONSTRAINT "patient_access_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_access" ADD CONSTRAINT "patient_access_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sync_scope" ADD CONSTRAINT "sync_scope_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_access_user_patient_idx" ON "patient_access" USING btree ("user_id","patient_id");--> statement-breakpoint
CREATE INDEX "patient_access_patient_idx" ON "patient_access" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "patient_access_look_until_idx" ON "patient_access" USING btree ("look_until");--> statement-breakpoint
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
--   * accounts not approved (users.authorized is not true): nothing.
--
-- Triggers keep both tables current on every write to users, admins, patients,
-- patient_care_team, chart_access_grants, surgical_cases and case_staff, so no code path can
-- forget them. Looks end by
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
    WHEN u.account_type::text <> 'Doctor' THEN 'all'
    WHEN EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id) THEN 'all'
    ELSE 'chart'
  END
  FROM users u
  WHERE u.id = p_user
$$;

-- The patient_access rows there should be, for one user and/or one patient (NULL = all).
-- Reason: the strongest that applies (care_team, specialty, case, then look); w_until is set
-- only for a look.
CREATE OR REPLACE FUNCTION chart_access_wanted(p_user uuid, p_patient uuid)
RETURNS TABLE (w_user uuid, w_patient uuid, w_reason text, w_until timestamptz)
LANGUAGE sql STABLE AS $$
  WITH doctors AS (
    SELECT u.id, lower(btrim(u.email, E' \t\r\n')) AS email, u.doctor_specialty
    FROM users u
    WHERE u.authorized IS TRUE
      AND u.account_type::text = 'Doctor'
      AND NOT EXISTS (SELECT 1 FROM admins a WHERE a.user_id = u.id)
      AND (p_user IS NULL OR u.id = p_user)
  ),
  pats AS (
    SELECT p.id, p.specialties, p.care_team
    FROM patients p
    WHERE p_patient IS NULL OR p.id = p_patient
  ),
  team_rows AS (
    SELECT ct.user_id, ct.patient_id
    FROM patient_care_team ct
    JOIN doctors d ON d.id = ct.user_id
    JOIN pats p ON p.id = ct.patient_id
    WHERE ct.removed_at IS NULL
  ),
  team_json AS (
    SELECT p.id AS patient_id,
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
    FROM team_json tj JOIN doctors d ON tj.member_id = d.id::text
    UNION
    SELECT d.id AS user_id, tj.patient_id
    FROM team_json tj JOIN doctors d ON tj.member_email = d.email
    WHERE d.email <> ''
  ),
  pat_spec AS (
    SELECT p.id AS patient_id, lower(btrim(s, E' \t\r\n')) AS spec
    FROM pats p CROSS JOIN LATERAL unnest(coalesce(p.specialties, '{}'::text[])) AS s
  ),
  doc_spec AS (
    SELECT d.id AS user_id, lower(btrim(s, E' \t\r\n')) AS spec
    FROM doctors d CROSS JOIN LATERAL unnest(coalesce(d.doctor_specialty, '{}'::text[])) AS s
    WHERE btrim(s, E' \t\r\n') <> ''
  ),
  spec_match AS (
    SELECT DISTINCT ds.user_id, ps.patient_id
    FROM pat_spec ps JOIN doc_spec ds ON ds.spec = ps.spec
  ),
  looks AS (
    SELECT g.user_id, g.patient_id, max(g.expires_at) AS until
    FROM chart_access_grants g
    JOIN doctors d ON d.id = g.user_id
    JOIN pats p ON p.id = g.patient_id
    WHERE g.revoked_at IS NULL AND g.expires_at > now()
    GROUP BY g.user_id, g.patient_id
  ),
  -- Named on an anesthesia case (its maker, its charting user, its staff): the server lets them
  -- open that case (lib/anesthesia/http.ts mayOpen), and the case screens read the chart's
  -- weight and allergies, so the phone holds the chart's rows. The chart screen itself still
  -- applies the chart rule.
  case_rows AS (
    SELECT c.created_by_id AS user_id, c.patient_id
    FROM surgical_cases c JOIN doctors d ON d.id = c.created_by_id JOIN pats p ON p.id = c.patient_id
    UNION
    SELECT c.charting_user_id, c.patient_id
    FROM surgical_cases c JOIN doctors d ON d.id = c.charting_user_id JOIN pats p ON p.id = c.patient_id
    UNION
    SELECT s.user_id, s.patient_id
    FROM case_staff s JOIN doctors d ON d.id = s.user_id JOIN pats p ON p.id = s.patient_id
    WHERE s.status::text = 'final'
  ),
  everything AS (
    SELECT user_id, patient_id, 1 AS strength, NULL::timestamptz AS until FROM team_rows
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
    CASE strength WHEN 1 THEN 'care_team' WHEN 2 THEN 'specialty' WHEN 3 THEN 'case' ELSE 'look' END,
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
  IF TG_OP = 'UPDATE'
     AND OLD.authorized IS NOT DISTINCT FROM NEW.authorized
     AND OLD.account_type IS NOT DISTINCT FROM NEW.account_type
     AND OLD.doctor_specialty IS NOT DISTINCT FROM NEW.doctor_specialty
     AND OLD.email IS NOT DISTINCT FROM NEW.email THEN
    RETURN NULL;
  END IF;
  PERFORM chart_access_refresh(NEW.id, NULL);
  RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER chart_access_users
  AFTER INSERT OR UPDATE OF authorized, account_type, doctor_specialty, email ON users
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_users();

CREATE OR REPLACE FUNCTION chart_access_on_admins() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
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
UPDATE note_edits SET patient_id = n.patient_id FROM notes n WHERE n.id = note_edits.note_id AND note_edits.patient_id IS NULL;
--> statement-breakpoint
-- The sync rules read the new tables (and note_edits.patient_id). Where the publication is FOR ALL
-- TABLES (how the setup scripts make it) this is a no-op; for a per-table publication it adds
-- them. PowerSync reads the publication named "powersync"; older setups named it
-- powersync_publication.
DO $$
DECLARE
  pub text;
  tbl text;
BEGIN
  FOREACH pub IN ARRAY ARRAY['powersync', 'powersync_publication']
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = pub) THEN
      CONTINUE;
    END IF;
    IF (SELECT puballtables FROM pg_publication WHERE pubname = pub) THEN
      CONTINUE;
    END IF;
    FOREACH tbl IN ARRAY ARRAY['sync_scope', 'patient_access', 'note_edits']
    LOOP
      BEGIN
        EXECUTE format('ALTER PUBLICATION %I ADD TABLE %I', pub, tbl);
      EXCEPTION WHEN duplicate_object THEN
        NULL;
      END;
    END LOOP;
  END LOOP;
END $$;
