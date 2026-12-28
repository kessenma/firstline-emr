-- gate: allow-auto-apply — additive: two new tables (team_members, case_room_teams), new
-- nullable or defaulted columns on patients, user_settings, surgical_cases and
-- mission_case_settings, and functions and triggers added. The one write is
-- team_members_backfill(): it copies users.missions into the new table, with the copy trigger
-- held off, so users.missions stays exactly as it was. No column or table goes.
--
CREATE TABLE "case_room_teams" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"day" date NOT NULL,
	"room" varchar(64) NOT NULL,
	"role" varchar(16) NOT NULL,
	"user_id" uuid,
	"local_staff_id" uuid,
	"name" text NOT NULL,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL,
	"published_by_id" uuid,
	"published_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_room_teams_slot_space" UNIQUE NULLS NOT DISTINCT("scope_key","day","room","role","demo_space")
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" varchar(16) DEFAULT 'mission' NOT NULL,
	"mission_id" uuid,
	"user_id" uuid NOT NULL,
	"joined_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone,
	"added_by_id" uuid,
	"added_by_name" text,
	"left_by_id" uuid,
	"how" varchar(16) DEFAULT 'admin' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "team_members_parent" CHECK ("team_members"."kind" <> 'mission' OR "team_members"."mission_id" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "planned_operation" text;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "planned_minutes" integer;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "time_format" varchar(8) DEFAULT 'auto' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "time_zone_mode" varchar(8) DEFAULT 'mission' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "home_time_zone" varchar(64);--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "ended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "day_start" varchar(5) DEFAULT '08:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "day_end" varchar(5) DEFAULT '16:00' NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "assistant_rules" jsonb DEFAULT '{"complexEarly":{"on":true,"weight":3},"keepStandby":{"on":true,"weight":3},"day1OlderFirst":{"on":true,"weight":3},"youngestFirst":{"on":true,"weight":3},"balanceSurgeons":{"on":true,"weight":3}}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "people_mode" varchar(16) DEFAULT 'room_teams' NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "packing" varchar(8) DEFAULT 'spread' NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "fill_target_percent" integer DEFAULT 80 NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "use_clearing_plan" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "mission_case_settings" ADD COLUMN "specialty_minutes" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_local_staff_id_mission_local_staff_id_fk" FOREIGN KEY ("local_staff_id") REFERENCES "public"."mission_local_staff"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_room_teams" ADD CONSTRAINT "case_room_teams_published_by_id_users_id_fk" FOREIGN KEY ("published_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_left_by_id_users_id_fk" FOREIGN KEY ("left_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "case_room_teams_mission_day_idx" ON "case_room_teams" USING btree ("mission_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "team_members_current_idx" ON "team_members" USING btree ("kind","mission_id","user_id") WHERE "team_members"."left_at" is null;--> statement-breakpoint
CREATE INDEX "team_members_user_idx" ON "team_members" USING btree ("user_id","left_at");--> statement-breakpoint
CREATE INDEX "team_members_mission_idx" ON "team_members" USING btree ("mission_id","left_at");--> statement-breakpoint
-- My cases round 2: mission membership (db/migrations/my_cases_round2.sql).
--
-- docs/features/my-cases/contract.md (Round 2, Mission membership). Applied by the
-- my_cases_round2 migration and, on a fresh install, after the baseline and after my_cases.sql
-- (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.
--
--   1. team_members is where membership lives; users.missions stays as a copy of each person's
--      current rows (ordered by joined_at), written only by the trigger below, so code, phones
--      and backups that still read the array see the same thing.
--   2. Demo servers: a membership row takes its member's space.
--   3. team_members_backfill() fills team_members from users.missions for every account that
--      has no rows yet (ids that name no mission are left out, a mission named twice counts
--      once). It leaves users.missions exactly as it was. The migration calls it once; a
--      restore of a backup made before round 2 calls it again (lib/backup).

-- The person's current missions as the array users.missions holds.
CREATE OR REPLACE FUNCTION team_members_mission_ids(p_user uuid) RETURNS text[]
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(array_agg(t.mission_id::text ORDER BY t.joined_at, t.created_at, t.id), '{}'::text[])
  FROM team_members t
  WHERE t.user_id = p_user AND t.kind = 'mission' AND t.left_at IS NULL AND t.mission_id IS NOT NULL
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION team_members_users_missions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_users uuid[];
  v_user uuid;
BEGIN
  -- The backfill copies the array into rows; writing it back would only reorder it.
  IF current_setting('firstline.team_members_backfill', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_users := ARRAY[OLD.user_id];
  ELSIF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    v_users := ARRAY[OLD.user_id, NEW.user_id];
  ELSE
    v_users := ARRAY[NEW.user_id];
  END IF;
  FOREACH v_user IN ARRAY v_users LOOP
    UPDATE users u SET missions = team_members_mission_ids(v_user)
    WHERE u.id = v_user AND u.missions IS DISTINCT FROM team_members_mission_ids(v_user);
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER team_members_users_missions
  AFTER INSERT OR UPDATE OR DELETE ON team_members
  FOR EACH ROW EXECUTE FUNCTION team_members_users_missions();
--> statement-breakpoint

-- Demo servers: a membership row is in its member's space.
CREATE OR REPLACE FUNCTION demo_space_from_member() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT u.demo_space INTO NEW.demo_space FROM users u WHERE u.id = NEW.user_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_member
  BEFORE INSERT OR UPDATE OF user_id, demo_space ON team_members
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_member();
--> statement-breakpoint

-- Rows from users.missions for every account without any row yet. Answers how many it made.
CREATE OR REPLACE FUNCTION team_members_backfill() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM set_config('firstline.team_members_backfill', 'on', true);
  WITH listed AS (
    SELECT DISTINCT ON (u.id, m.id) u.id AS user_id, m.id AS mission_id, x.ord
    FROM users u
    CROSS JOIN LATERAL unnest(u.missions) WITH ORDINALITY AS x(mission_text, ord)
    JOIN missions m ON m.id::text = x.mission_text
    WHERE u.missions IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM team_members t WHERE t.user_id = u.id)
    ORDER BY u.id, m.id, x.ord
  ), made AS (
    INSERT INTO team_members (kind, mission_id, user_id, joined_at, how)
    SELECT 'mission', l.mission_id, l.user_id, now() + make_interval(secs => l.ord / 1000000.0), 'backfill'
    FROM listed l
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM made;
  PERFORM set_config('firstline.team_members_backfill', 'off', true);
  RETURN v_count;
END;
$$;
--> statement-breakpoint

SELECT team_members_backfill();
