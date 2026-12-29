-- gate: allow-auto-apply — additive only; the one UPDATE is inside a trigger function, closes requests made later, and runs on no stored row
-- Anesthesia record, round 2 (docs/features/anesthesia/round-2/contract.md).
-- Additive only: eight new tables, four new columns with a fixed default or null, their indexes
-- and foreign keys, then the functions and triggers of anesthesia_round2.sql (the same text, so
-- a fresh install and an upgraded server end up alike). No stored row is written: the new
-- columns take their default without a rewrite, and nothing is filled in afterwards. The one
-- statement that changes rows is inside a trigger function, for requests made later.
-- Phones download their data again once the sync service is redeployed with the new rules.
CREATE TABLE "anesthesia_list_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"list" varchar(16) NOT NULL,
	"row_key" varchar(64) NOT NULL,
	"change" varchar(16) NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"by_id" uuid,
	"by_name" text,
	"by_as" varchar(16) NOT NULL,
	"mission_id" uuid,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anesthesia_request_events" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request_id" uuid NOT NULL,
	"what" varchar(16) NOT NULL,
	"by_id" uuid,
	"by_name" text,
	"to_id" uuid,
	"to_name" text,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "anesthesia_requests" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"reason" varchar(32) NOT NULL,
	"reason_other" varchar(80),
	"urgency" varchar(8) NOT NULL,
	"wanted_on" date,
	"asked_by_id" uuid,
	"asked_by_name" text NOT NULL,
	"asked_at" timestamp with time zone DEFAULT now() NOT NULL,
	"held_by_id" uuid,
	"held_by_name" text,
	"held_since" timestamp with time zone,
	"told_again_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	"closed_by_id" uuid,
	"closed_by_name" text,
	"close_reason" varchar(16),
	"case_id" uuid,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_handoffs" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"went_to" varchar(64) NOT NULL,
	"went_to_label" varchar(80) NOT NULL,
	"went_to_note" text,
	"receiver_user_id" uuid,
	"receiver_name" text,
	"receiver_role" varchar(64)
);
--> statement-breakpoint
CREATE TABLE "case_infusion_steps" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"happened_at" timestamp with time zone NOT NULL,
	"entered_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"replaces" uuid,
	"addendum" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"infusion_id" uuid NOT NULL,
	"step" varchar(8) NOT NULL,
	"drug" text NOT NULL,
	"drug_key" varchar(64),
	"strength" text,
	"route" varchar(64),
	"rate" numeric,
	"rate_unit" varchar(32),
	"total" numeric,
	"total_unit" varchar(32),
	"total_source" varchar(8)
);
--> statement-breakpoint
CREATE TABLE "mission_anesthesia_settings" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"drip_figure" boolean DEFAULT false NOT NULL,
	"list_last_round" boolean DEFAULT true NOT NULL,
	"recovery_round_minutes" integer DEFAULT 15 NOT NULL,
	"destinations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sheet_keepers" varchar(16) DEFAULT 'lead' NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_anesthesia_settings_scope_space" UNIQUE NULLS NOT DISTINCT("scope_key","demo_space")
);
--> statement-breakpoint
CREATE TABLE "mission_drug_sheet_changes" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"row_id" uuid NOT NULL,
	"mission_id" uuid,
	"part" varchar(8) NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"by_id" uuid,
	"by_name" text,
	"typed_at" timestamp with time zone,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"via" varchar(8) NOT NULL,
	"kept" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "mission_drug_sheet_rows" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"drug_key" varchar(64),
	"name" varchar(255) NOT NULL,
	"strength" text,
	"amount_unit" varchar(16),
	"on_site" varchar(16) DEFAULT 'not_known' NOT NULL,
	"amount" numeric(9, 2),
	"amount_note" varchar(40),
	"on_site_by_name" text,
	"on_site_at" timestamp with time zone,
	"needed" boolean DEFAULT false NOT NULL,
	"needed_amount" numeric(9, 2),
	"needed_note" varchar(40),
	"needed_by_name" text,
	"needed_at" timestamp with time zone,
	"note" varchar(200),
	"source" varchar(16) DEFAULT 'team' NOT NULL,
	"reported_by_name" text,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mission_drug_sheet_rows_drug_space" UNIQUE NULLS NOT DISTINCT("scope_key","name","strength","demo_space")
);
--> statement-breakpoint
ALTER TABLE "patient_media" ADD COLUMN "case_id" uuid;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "anesthesia_leads_edit_lists" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "kind" varchar(16) DEFAULT 'operation' NOT NULL;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD COLUMN "short_kind" varchar(32);--> statement-breakpoint
ALTER TABLE "anesthesia_list_changes" ADD CONSTRAINT "anesthesia_list_changes_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_list_changes" ADD CONSTRAINT "anesthesia_list_changes_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_request_events" ADD CONSTRAINT "anesthesia_request_events_request_id_anesthesia_requests_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."anesthesia_requests"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_request_events" ADD CONSTRAINT "anesthesia_request_events_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_request_events" ADD CONSTRAINT "anesthesia_request_events_to_id_users_id_fk" FOREIGN KEY ("to_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_asked_by_id_users_id_fk" FOREIGN KEY ("asked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_held_by_id_users_id_fk" FOREIGN KEY ("held_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_closed_by_id_users_id_fk" FOREIGN KEY ("closed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_requests" ADD CONSTRAINT "anesthesia_requests_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_handoffs" ADD CONSTRAINT "case_handoffs_receiver_user_id_users_id_fk" FOREIGN KEY ("receiver_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_infusion_steps" ADD CONSTRAINT "case_infusion_steps_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_anesthesia_settings" ADD CONSTRAINT "mission_anesthesia_settings_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_anesthesia_settings" ADD CONSTRAINT "mission_anesthesia_settings_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_sheet_changes" ADD CONSTRAINT "mission_drug_sheet_changes_row_id_mission_drug_sheet_rows_id_fk" FOREIGN KEY ("row_id") REFERENCES "public"."mission_drug_sheet_rows"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_sheet_changes" ADD CONSTRAINT "mission_drug_sheet_changes_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_sheet_changes" ADD CONSTRAINT "mission_drug_sheet_changes_by_id_users_id_fk" FOREIGN KEY ("by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_sheet_rows" ADD CONSTRAINT "mission_drug_sheet_rows_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_sheet_rows" ADD CONSTRAINT "mission_drug_sheet_rows_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anesthesia_list_changes_row_idx" ON "anesthesia_list_changes" USING btree ("list","row_key","at");--> statement-breakpoint
CREATE INDEX "anesthesia_request_events_request_idx" ON "anesthesia_request_events" USING btree ("request_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "anesthesia_requests_open_idx" ON "anesthesia_requests" USING btree ("patient_id") WHERE "anesthesia_requests"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "anesthesia_requests_scope_open_idx" ON "anesthesia_requests" USING btree ("scope_key") WHERE "anesthesia_requests"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "case_handoffs_case_happened_idx" ON "case_handoffs" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_handoffs_replaces_idx" ON "case_handoffs" USING btree ("replaces") WHERE "case_handoffs"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_infusion_steps_case_happened_idx" ON "case_infusion_steps" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_infusion_steps_replaces_idx" ON "case_infusion_steps" USING btree ("replaces") WHERE "case_infusion_steps"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_infusion_steps_infusion_idx" ON "case_infusion_steps" USING btree ("infusion_id");--> statement-breakpoint
CREATE INDEX "mission_drug_sheet_changes_row_idx" ON "mission_drug_sheet_changes" USING btree ("row_id","at");--> statement-breakpoint
ALTER TABLE "patient_media" ADD CONSTRAINT "patient_media_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_media_case_id_idx" ON "patient_media" USING btree ("case_id") WHERE "patient_media"."case_id" IS NOT NULL;--> statement-breakpoint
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
  UPDATE anesthesia_requests
  SET closed_at = now(),
      closed_by_id = NEW.created_by_id,
      closed_by_name = NEW.created_by_name,
      close_reason = 'case_made',
      case_id = NEW.id,
      updated_at = now()
  WHERE patient_id = NEW.patient_id
    AND closed_at IS NULL
    AND asked_at <= NEW.received_at
    AND (NEW.kind = 'short' OR reason = 'operation');
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER anesthesia_request_closed_by_case
  AFTER INSERT ON surgical_cases
  FOR EACH ROW EXECUTE FUNCTION anesthesia_request_close_for_case();
