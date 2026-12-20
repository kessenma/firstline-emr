-- The anesthesia record and the beta feature switches (docs/features/anesthesia, D1, D8, D10,
-- D21, D22). Adds thirteen tables and three types; changes nothing that exists. Generated from
-- db/schema/anesthesia.ts; the blocks at the end add the synced tables to the PowerSync
-- publication (org_feature_flags is not synced: clients read it through /api/org/profile).
CREATE TYPE "public"."case_entry_status" AS ENUM('final', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."case_staffing_mode" AS ENUM('provider', 'surgeon_led', 'local_only');--> statement-breakpoint
CREATE TYPE "public"."surgical_case_status" AS ENUM('planned', 'running', 'recovery', 'signed');--> statement-breakpoint
CREATE TABLE "anesthesia_assessments" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"case_id" uuid,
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
	"asa_class" smallint,
	"asa_emergency" boolean DEFAULT false NOT NULL,
	"airway" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_solids_at" timestamp with time zone,
	"last_clear_fluids_at" timestamp with time zone,
	"history" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"plan" text,
	"consent_noted" boolean DEFAULT false NOT NULL,
	"ready" boolean DEFAULT false NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_checklist" (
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
	"pause" varchar(32) NOT NULL,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_controlled_drugs" (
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
	"drug" text NOT NULL,
	"drug_key" varchar(64),
	"drawn_up" numeric,
	"wasted" numeric,
	"unit" varchar(32) NOT NULL,
	"witness_user_id" uuid,
	"witness_name" text
);
--> statement-breakpoint
CREATE TABLE "case_doses" (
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
	"drug" text NOT NULL,
	"drug_key" varchar(64),
	"strength" text,
	"dose" numeric NOT NULL,
	"unit" varchar(32) NOT NULL,
	"route" varchar(64),
	"called_out_by" text,
	"read_back" boolean DEFAULT false NOT NULL,
	"with_epinephrine" boolean DEFAULT false NOT NULL,
	"volume_ml" numeric,
	"mg_per_ml" numeric
);
--> statement-breakpoint
CREATE TABLE "case_events" (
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
	"kind" varchar(40) NOT NULL,
	"detail" text
);
--> statement-breakpoint
CREATE TABLE "case_fluids" (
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
	"kind" varchar(32) NOT NULL,
	"label" text,
	"volume_ml" numeric NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_readings" (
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
	"pulse" numeric,
	"systolic" numeric,
	"diastolic" numeric,
	"spo2" numeric,
	"etco2" numeric,
	"respiration" numeric,
	"temperature" numeric,
	"responds_to_voice" varchar(8)
);
--> statement-breakpoint
CREATE TABLE "case_staff" (
	"id" uuid PRIMARY KEY NOT NULL,
	"case_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"user_id" uuid,
	"name" text NOT NULL,
	"role" varchar(32) NOT NULL,
	"provider_type" varchar(32),
	"from_at" timestamp with time zone NOT NULL,
	"until_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"uploaded_by_id" uuid,
	"status" "case_entry_status" DEFAULT 'final' NOT NULL,
	"struck_at" timestamp with time zone,
	"struck_by_id" uuid,
	"struck_by_name" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "case_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"technique" text,
	"steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"drug_buttons" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reminders" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "case_templates_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "drug_list" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" text NOT NULL,
	"strengths" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"unit" varchar(32) NOT NULL,
	"route" varchar(64) NOT NULL,
	"drug_class" varchar(64),
	"controlled" boolean DEFAULT false NOT NULL,
	"antibiotic" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_by_id" uuid,
	"updated_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "drug_list_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "la_limit_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"table_id" varchar(32),
	"own_rows" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"picked_by_id" uuid,
	"picked_by_name" text,
	"picked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "org_feature_flags" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"changed_by_id" uuid,
	"changed_by_name" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "surgical_cases" (
	"id" uuid PRIMARY KEY NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"mission_id" uuid,
	"hospital" varchar(255),
	"operation" text NOT NULL,
	"staffing_mode" "case_staffing_mode" NOT NULL,
	"technique" text DEFAULT '' NOT NULL,
	"template_key" varchar(64) DEFAULT '' NOT NULL,
	"monitors" jsonb NOT NULL,
	"skipped_steps" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"no_separate_watcher" boolean DEFAULT false NOT NULL,
	"status" "surgical_case_status" DEFAULT 'running' NOT NULL,
	"charting_user_id" uuid,
	"charting_user_name" text,
	"charting_device_id" varchar(128),
	"charting_since" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	"created_by_id" uuid,
	"created_by_name" text NOT NULL,
	"device_id" varchar(128) NOT NULL,
	"signed_at" timestamp with time zone,
	"signed_by_id" uuid,
	"signed_by_name" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "anesthesia_assessments" ADD CONSTRAINT "anesthesia_assessments_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_checklist" ADD CONSTRAINT "case_checklist_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_controlled_drugs" ADD CONSTRAINT "case_controlled_drugs_witness_user_id_users_id_fk" FOREIGN KEY ("witness_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_doses" ADD CONSTRAINT "case_doses_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_events" ADD CONSTRAINT "case_events_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_fluids" ADD CONSTRAINT "case_fluids_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_readings" ADD CONSTRAINT "case_readings_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_case_id_surgical_cases_id_fk" FOREIGN KEY ("case_id") REFERENCES "public"."surgical_cases"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_uploaded_by_id_users_id_fk" FOREIGN KEY ("uploaded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_staff" ADD CONSTRAINT "case_staff_struck_by_id_users_id_fk" FOREIGN KEY ("struck_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "case_templates" ADD CONSTRAINT "case_templates_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "drug_list" ADD CONSTRAINT "drug_list_updated_by_id_users_id_fk" FOREIGN KEY ("updated_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "la_limit_tables" ADD CONSTRAINT "la_limit_tables_picked_by_id_users_id_fk" FOREIGN KEY ("picked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "org_feature_flags" ADD CONSTRAINT "org_feature_flags_changed_by_id_users_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_charting_user_id_users_id_fk" FOREIGN KEY ("charting_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "surgical_cases" ADD CONSTRAINT "surgical_cases_signed_by_id_users_id_fk" FOREIGN KEY ("signed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "anesthesia_assessments_patient_happened_idx" ON "anesthesia_assessments" USING btree ("patient_id","happened_at");--> statement-breakpoint
CREATE INDEX "anesthesia_assessments_case_idx" ON "anesthesia_assessments" USING btree ("case_id");--> statement-breakpoint
CREATE UNIQUE INDEX "anesthesia_assessments_replaces_idx" ON "anesthesia_assessments" USING btree ("replaces") WHERE "anesthesia_assessments"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_checklist_case_happened_idx" ON "case_checklist" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_checklist_replaces_idx" ON "case_checklist" USING btree ("replaces") WHERE "case_checklist"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_controlled_drugs_case_happened_idx" ON "case_controlled_drugs" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_controlled_drugs_replaces_idx" ON "case_controlled_drugs" USING btree ("replaces") WHERE "case_controlled_drugs"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_doses_case_happened_idx" ON "case_doses" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_doses_replaces_idx" ON "case_doses" USING btree ("replaces") WHERE "case_doses"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_events_case_happened_idx" ON "case_events" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_events_replaces_idx" ON "case_events" USING btree ("replaces") WHERE "case_events"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_fluids_case_happened_idx" ON "case_fluids" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_fluids_replaces_idx" ON "case_fluids" USING btree ("replaces") WHERE "case_fluids"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_readings_case_happened_idx" ON "case_readings" USING btree ("case_id","happened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "case_readings_replaces_idx" ON "case_readings" USING btree ("replaces") WHERE "case_readings"."replaces" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "case_staff_case_idx" ON "case_staff" USING btree ("case_id");--> statement-breakpoint
CREATE INDEX "la_limit_tables_picked_at_idx" ON "la_limit_tables" USING btree ("picked_at");--> statement-breakpoint
CREATE INDEX "surgical_cases_patient_created_idx" ON "surgical_cases" USING btree ("patient_id","created_at");--> statement-breakpoint
CREATE INDEX "surgical_cases_status_idx" ON "surgical_cases" USING btree ("status");--> statement-breakpoint
-- The twelve tables of the record sync to phones in the `anesthesia_record` bucket. Same guard as
-- the visits tables, one table per block so one already published doesn't skip the others. The
-- publication name matches POWERSYNC_PUBLICATION (default: powersync_publication).
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE surgical_cases;
EXCEPTION WHEN undefined_object THEN
  -- Publication doesn't exist (local dev without PowerSync)
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  -- Table already in the publication
  NULL;
WHEN SQLSTATE '55000' THEN
  -- Publication is FOR ALL TABLES; individual adds not needed
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_staff;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_events;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_doses;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_fluids;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_readings;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_checklist;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_controlled_drugs;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE anesthesia_assessments;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE case_templates;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE drug_list;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE la_limit_tables;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;
