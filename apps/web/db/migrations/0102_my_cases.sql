-- gate: allow-auto-apply — additive: seven new tables, new nullable or defaulted columns on
-- surgical_cases and user_settings, two NOT NULL constraints relaxed (staffing_mode, monitors),
-- and functions and triggers added or replaced. No row is written and no column or table goes.
--
CREATE TABLE "case_assignments" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"local_staff_id" uuid,
	"role" varchar(32) NOT NULL,
	"state" varchar(8) DEFAULT 'on' NOT NULL,
	"via" varchar(16) DEFAULT 'planner' NOT NULL,
	"added_by_id" uuid,
	"added_by_name" text,
	"published_at" timestamp with time zone,
	"removed_at" timestamp with time zone,
	"removed_by_id" uuid,
	"removed_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_calls" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"gap" varchar(16) NOT NULL,
	"sent_by_id" uuid,
	"sent_by_name" text,
	"sent_at" timestamp with time zone DEFAULT now() NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"closed_at" timestamp with time zone,
	"closed_by_id" uuid,
	"closed_by_name" text,
	"close_reason" varchar(16)
);
--> statement-breakpoint
CREATE TABLE "case_list_drafts" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"day" date NOT NULL,
	"data" jsonb NOT NULL,
	"edited_by_id" uuid,
	"edited_by_name" text,
	"edited_at" timestamp with time zone DEFAULT now() NOT NULL,
	"edited_on" varchar(8) DEFAULT 'web' NOT NULL,
	"reminded_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_list_drafts_scope_day_space" UNIQUE NULLS NOT DISTINCT("scope_key","day","demo_space")
);
--> statement-breakpoint
CREATE TABLE "case_list_publications" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"day" date NOT NULL,
	"published_by_id" uuid,
	"published_by_name" text,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"summary" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"sent_to_chat" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mission_case_settings" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"style" varchar(16) DEFAULT 'pick_own' NOT NULL,
	"itinerary" varchar(16) DEFAULT 'on_ground' NOT NULL,
	"day_arranged_by" varchar(8) DEFAULT 'on_case' NOT NULL,
	"anesthesia_source" varchar(16) DEFAULT 'visiting' NOT NULL,
	"time_zone" varchar(64),
	"rooms" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reminder_time" varchar(5) DEFAULT '17:00' NOT NULL,
	"reminder_push" boolean DEFAULT true NOT NULL,
	"no_list_reminded_on" date,
	"pre_arrival_reminded_at" timestamp with time zone,
	"updated_by_id" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_case_settings_scope_space" UNIQUE NULLS NOT DISTINCT("scope_key","demo_space")
);
--> statement-breakpoint
CREATE TABLE "mission_local_staff" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"name" text NOT NULL,
	"role" varchar(64),
	"active" boolean DEFAULT true NOT NULL,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mission_roles" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"user_id" uuid NOT NULL,
	"role" varchar(16) NOT NULL,
	"added_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_roles_scope_user_role_space" UNIQUE NULLS NOT DISTINCT("scope_key","user_id","role","demo_space")
);
--> statement-breakpoint
ALTER TABLE "surgical_cases" ALTER COLUMN "staffing_mode" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "surgical_cases" ALTER COLUMN "monitors" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "notify_case_list" boolean DEFAULT true;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "start_screen" varchar(16) DEFAULT 'dashboard' NOT NULL;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "planned_on" date;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "room" varchar(64);--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "list_position" integer;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "planned_minutes" integer;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "standby" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "confirmed_by_id" uuid;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "confirmed_by_name" text;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "cancelled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "cancelled_by_id" uuid;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "cancelled_by_name" text;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "cancel_reason" text;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "plan_changed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "plan_changed_by_name" text;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_local_staff_id_mission_local_staff_id_fk" FOREIGN KEY ("local_staff_id") REFERENCES "public"."mission_local_staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_assignments" ADD CONSTRAINT "case_assignments_removed_by_id_users_id_fk" FOREIGN KEY ("removed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_sent_by_id_users_id_fk" FOREIGN KEY ("sent_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_calls" ADD CONSTRAINT "case_calls_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_list_drafts" ADD CONSTRAINT "case_list_drafts_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_list_drafts" ADD CONSTRAINT "case_list_drafts_edited_by_id_users_id_fk" FOREIGN KEY ("edited_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_list_publications" ADD CONSTRAINT "case_list_publications_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_list_publications" ADD CONSTRAINT "case_list_publications_published_by_id_users_id_fk" FOREIGN KEY ("published_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD CONSTRAINT "mission_case_settings_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD CONSTRAINT "mission_case_settings_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_local_staff" ADD CONSTRAINT "mission_local_staff_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_local_staff" ADD CONSTRAINT "mission_local_staff_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_roles" ADD CONSTRAINT "mission_roles_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_roles" ADD CONSTRAINT "mission_roles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_roles" ADD CONSTRAINT "mission_roles_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_assignments_case_idx" ON "case_assignments" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "case_assignments_user_idx" ON "case_assignments" USING btree ("user_id","removed_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_assignments_case_user_live_idx" ON "case_assignments" USING btree ("case_id","user_id") WHERE "case_assignments"."removed_at" is null and "case_assignments"."user_id" is not null;--> statement-breakpoint
CREATE INDEX "case_calls_case_idx" ON "case_calls" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "case_calls_open_idx" ON "case_calls" USING btree ("case_id","gap") WHERE "case_calls"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "case_list_publications_scope_day_idx" ON "case_list_publications" USING btree ("scope_key","day","published_at");--> statement-breakpoint
CREATE INDEX "mission_local_staff_scope_idx" ON "mission_local_staff" USING btree ("scope_key");--> statement-breakpoint
CREATE INDEX "mission_roles_user_idx" ON "mission_roles" USING btree ("user_id");--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_confirmed_by_id_users_id_fk" FOREIGN KEY ("confirmed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_cancelled_by_id_users_id_fk" FOREIGN KEY ("cancelled_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "surgical_cases_mission_day_idx" ON "surgical_cases" USING btree ("mission_id","planned_on");--> statement-breakpoint
-- My cases: functions and triggers (db/migrations/my_cases.sql).
--
-- docs/features/my-cases/contract.md (Tables, Demo spaces). Applied by the my_cases migration
-- and, on a fresh install, after the baseline and after chart_sync_scope.sql, demo_spaces.sql
-- and specialties.sql (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.
--
--   1. Demo servers: case_assignments and case_calls take their patient's space, like every
--      chart row (demo_space_from_patient, demo_spaces.sql). The mission-keyed tables get the
--      caller's space from the routes and from a visitor's copy.
--   2. A visitor's copy of a draft points at the visitor's own copies of the cases, patients and
--      assignments it names (my_cases_copy_draft, called by lib/demo/spaces.ts).
--   3. The chart rule: a live, published assignment on a case puts the chart on the person's
--      phone (reason 'case'), as being named on the case's staff does, and a case still on the
--      list (planned, with a day) is not its maker's chart until it starts: planning or
--      publishing a list puts no chart on the planner's phone. chart_access_wanted is
--      chart_sync_scope.sql's function word for word with those two changes, and
--      chart_access_on_cases the same with a start or a new day also refreshing the maker
--      (lib/my-cases/migrationSql.test.ts holds the copies together). A trigger on
--      case_assignments brings patient_access in line on every write, the same shape as the
--      one on case_staff. An asked, unpublished or removed row puts nothing on a phone.

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON case_assignments
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON case_calls
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
--> statement-breakpoint

-- A draft copied into a visitor's space: every case, assignment and patient id it names becomes
-- the id of that row's copy (demo_copy_id), new cases included, so two visitors publishing the
-- same seeded draft make different cases. Accounts are swapped by the copy itself.
CREATE OR REPLACE FUNCTION my_cases_copy_draft(p_space uuid, p_data jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
  r record;
  v jsonb;
  v_cases jsonb := '{}'::jsonb;
  v_people jsonb := '{}'::jsonb;
BEGIN
  IF p_space IS NULL OR p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RETURN p_data;
  END IF;
  FOR r IN SELECT key, value FROM jsonb_each(coalesce(p_data -> 'cases', '{}'::jsonb)) LOOP
    v := r.value;
    IF jsonb_typeof(v -> 'new') = 'object' AND (v -> 'new') ? 'patientId' THEN
      v := jsonb_set(v, '{new,patientId}',
        to_jsonb(demo_copy_id(p_space, (v -> 'new' ->> 'patientId')::uuid)::text));
    END IF;
    v_cases := v_cases || jsonb_build_object(demo_copy_id(p_space, r.key::uuid)::text, v);
  END LOOP;
  FOR r IN SELECT key, value FROM jsonb_each(coalesce(p_data -> 'assignments', '{}'::jsonb)) LOOP
    v := r.value;
    IF v ? 'caseId' THEN
      v := jsonb_set(v, '{caseId}', to_jsonb(demo_copy_id(p_space, (v ->> 'caseId')::uuid)::text));
    END IF;
    v_people := v_people || jsonb_build_object(demo_copy_id(p_space, r.key::uuid)::text, v);
  END LOOP;
  RETURN p_data || jsonb_build_object('cases', v_cases, 'assignments', v_people);
END;
$$;
--> statement-breakpoint

-- The chart rule, with live assignments among the reasons a person holds a chart.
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
    -- My cases: a case on the list is its maker's only once it starts (my_cases.sql).
    WHERE c.status::text <> 'planned' OR c.planned_on IS NULL
    UNION
    SELECT c.charting_user_id, c.patient_id
    FROM surgical_cases c JOIN doctors d ON d.id = c.charting_user_id
    JOIN pats p ON p.id = c.patient_id AND p.sp = d.sp
    UNION
    SELECT s.user_id, s.patient_id
    FROM case_staff s JOIN doctors d ON d.id = s.user_id
    JOIN pats p ON p.id = s.patient_id AND p.sp = d.sp
    WHERE s.status::text = 'final'
    UNION
    -- My cases: a live, published assignment on a case (my_cases.sql).
    SELECT a.user_id, a.patient_id
    FROM case_assignments a JOIN doctors d ON d.id = a.user_id
    JOIN pats p ON p.id = a.patient_id AND p.sp = d.sp
    WHERE a.state = 'on' AND a.published_at IS NOT NULL AND a.removed_at IS NULL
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
--> statement-breakpoint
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
     AND OLD.charting_user_id IS NOT DISTINCT FROM NEW.charting_user_id
     -- My cases: starting a case on the list makes its maker's chart (my_cases.sql).
     AND OLD.status IS NOT DISTINCT FROM NEW.status
     AND OLD.planned_on IS NOT DISTINCT FROM NEW.planned_on THEN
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
--> statement-breakpoint

CREATE OR REPLACE FUNCTION chart_access_on_case_assignments() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A bulk writer (the demo reset, a demo visitor's copy) sets this for its transaction and
  -- brings both tables in line once at its end (chart_access_refresh).
  IF current_setting('firstline.chart_access_deferred', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'UPDATE'
     AND OLD.user_id IS NOT DISTINCT FROM NEW.user_id
     AND OLD.patient_id IS NOT DISTINCT FROM NEW.patient_id
     AND OLD.state IS NOT DISTINCT FROM NEW.state
     AND OLD.published_at IS NOT DISTINCT FROM NEW.published_at
     AND OLD.removed_at IS NOT DISTINCT FROM NEW.removed_at THEN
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
--> statement-breakpoint

CREATE OR REPLACE TRIGGER chart_access_case_assignments
  AFTER INSERT OR UPDATE OR DELETE ON case_assignments
  FOR EACH ROW EXECUTE FUNCTION chart_access_on_case_assignments();
