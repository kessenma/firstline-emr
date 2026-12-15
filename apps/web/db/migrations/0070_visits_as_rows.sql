-- Visits, vitals, labs and prescription lines as rows (OpenEMR compatibility Phase 4, D14, D15).
-- gate: allow-auto-apply — adds three tables and two nullable columns, fills them from existing rows (prescription lines, video calls, call transcripts, any old `visits` rows), then drops `visits` and its `covid_test` type, which no release reads (Q87). Fills notes.encounter_id, so linked transcript notes reach phones once more.
-- Planners with the same rules: lib/rx/items.ts (prescription lines), lib/visits/legacy.ts (old
-- visits rows), encounterStatusForCall in @firstline/shared/visits (call status). Not carried:
-- visits.file_upload_urls (Q84). rx_order_items stays out of the sync publication (Q71).
CREATE TYPE "public"."encounter_class" AS ENUM('AMB', 'VR', 'HH', 'FLD');--> statement-breakpoint
CREATE TYPE "public"."encounter_source" AS ENUM('clinician', 'video_call', 'import', 'legacy_visits');--> statement-breakpoint
CREATE TYPE "public"."encounter_status" AS ENUM('planned', 'in_progress', 'finished', 'cancelled', 'entered_in_error');--> statement-breakpoint
CREATE TYPE "public"."observation_category" AS ENUM('vital_signs', 'laboratory');--> statement-breakpoint
CREATE TYPE "public"."observation_source" AS ENUM('clinician', 'import', 'legacy_visits');--> statement-breakpoint
CREATE TYPE "public"."observation_status" AS ENUM('final', 'amended', 'entered_in_error');--> statement-breakpoint
CREATE TABLE "patient_encounters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"class" "encounter_class" NOT NULL,
	"status" "encounter_status" NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone,
	"reason_text" text,
	"mission_id" uuid,
	"video_call_session_id" uuid,
	"source" "encounter_source" DEFAULT 'clinician' NOT NULL,
	"recorded_by_id" uuid,
	"recorded_by_name" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "patient_encounters_video_call_session_id_unique" UNIQUE("video_call_session_id")
);
--> statement-breakpoint
CREATE TABLE "patient_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"encounter_id" uuid,
	"category" "observation_category" NOT NULL,
	"code_system" text,
	"code" varchar(64),
	"code_display" text,
	"text" text NOT NULL,
	"value_num" numeric,
	"unit" varchar(32),
	"value_text" text,
	"components" jsonb,
	"reference_range_text" text,
	"effective_at" timestamp with time zone NOT NULL,
	"status" "observation_status" DEFAULT 'final' NOT NULL,
	"note" text,
	"source" "observation_source" DEFAULT 'clinician' NOT NULL,
	"recorded_by_id" uuid,
	"recorded_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rx_order_items" (
	"id" uuid PRIMARY KEY NOT NULL,
	"rx_order_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"medication_text" text NOT NULL,
	"code_system" text,
	"code" varchar(64),
	"code_display" text,
	"dosage" text,
	"frequency" text,
	"diagnosis_text" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "rx_orders" ADD COLUMN "encounter_id" uuid;--> statement-breakpoint
ALTER TABLE "notes" ADD COLUMN "encounter_id" uuid;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_video_call_session_id_video_call_sessions_id_fk" FOREIGN KEY ("video_call_session_id") REFERENCES "public"."video_call_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rx_order_items" ADD CONSTRAINT "rx_order_items_rx_order_id_rx_orders_id_fk" FOREIGN KEY ("rx_order_id") REFERENCES "public"."rx_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rx_order_items" ADD CONSTRAINT "rx_order_items_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_encounters_patient_start_idx" ON "patient_encounters" USING btree ("patient_id","start_at");--> statement-breakpoint
CREATE INDEX "patient_encounters_updated_at_idx" ON "patient_encounters" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "patient_observations_patient_category_effective_idx" ON "patient_observations" USING btree ("patient_id","category","effective_at");--> statement-breakpoint
CREATE INDEX "patient_observations_encounter_idx" ON "patient_observations" USING btree ("encounter_id");--> statement-breakpoint
CREATE INDEX "patient_observations_updated_at_idx" ON "patient_observations" USING btree ("updated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "rx_order_items_order_position_idx" ON "rx_order_items" USING btree ("rx_order_id","position");--> statement-breakpoint
CREATE INDEX "rx_order_items_patient_idx" ON "rx_order_items" USING btree ("patient_id");--> statement-breakpoint
ALTER TABLE "rx_orders" ADD CONSTRAINT "rx_orders_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_encounter_id_patient_encounters_id_fk" FOREIGN KEY ("encounter_id") REFERENCES "public"."patient_encounters"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- uuid v5 for item and old-visit observation ids (same ids as lib/fhir/ids.ts derivedUuid).
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";--> statement-breakpoint
-- Helpers for this migration only (session-local, gone when it ends). ASCII whitespace, as the
-- TypeScript planners trim.
CREATE FUNCTION pg_temp.fl_trim(t text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT nullif(regexp_replace(t, '^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$', '', 'g'), '') $$;--> statement-breakpoint
CREATE FUNCTION pg_temp.fl_str(j json, k text) RETURNS text LANGUAGE sql IMMUTABLE AS
$$ SELECT CASE WHEN json_typeof(j -> k) = 'string' THEN pg_temp.fl_trim(j ->> k) END $$;--> statement-breakpoint
CREATE FUNCTION pg_temp.fl_num(r real) RETURNS numeric LANGUAGE sql IMMUTABLE AS
$$ SELECT CASE WHEN r IS NULL OR r IN ('NaN'::real, 'Infinity'::real, '-Infinity'::real) THEN NULL ELSE r::numeric END $$;--> statement-breakpoint
-- 1. One item per prescription line (lib/rx/items.ts planRxItems): position = index in the
-- JSON, id = uuid v5 of `<rx order id>:<index>`. Lines that aren't objects or have no text get none.
INSERT INTO "rx_order_items" ("id", "rx_order_id", "patient_id", "position", "medication_text", "dosage", "frequency", "diagnosis_text")
SELECT
  uuid_generate_v5('2683c2d8-151d-4ea2-b4b6-685124015b3d'::uuid, lower(o."id"::text) || ':' || (l.ord - 1)::text),
  o."id",
  o."patient_id",
  (l.ord - 1)::integer,
  coalesce(pg_temp.fl_str(l.line, 'medication'), ''),
  pg_temp.fl_str(l.line, 'dosage'),
  pg_temp.fl_str(l.line, 'frequency'),
  pg_temp.fl_str(l.line, 'diagnosis')
FROM "rx_orders" o
CROSS JOIN LATERAL json_array_elements(
  CASE WHEN json_typeof(o."prescriptions") = 'array' THEN o."prescriptions" ELSE '[]'::json END
) WITH ORDINALITY AS l(line, ord)
WHERE json_typeof(l.line) = 'object'
  AND coalesce(
    pg_temp.fl_str(l.line, 'medication'),
    pg_temp.fl_str(l.line, 'dosage'),
    pg_temp.fl_str(l.line, 'frequency'),
    pg_temp.fl_str(l.line, 'diagnosis')
  ) IS NOT NULL;--> statement-breakpoint
-- 2. One video visit per call (Kyle: one per call). Status as encounterStatusForCall.
INSERT INTO "patient_encounters" ("patient_id", "class", "status", "start_at", "end_at", "video_call_session_id", "source", "recorded_by_id", "recorded_by_name", "created_at", "updated_at")
SELECT
  vc."patient_id",
  'VR',
  CASE vc."status"
    WHEN 'completed' THEN 'finished'
    WHEN 'active' THEN 'in_progress'
    WHEN 'pending' THEN 'planned'
    ELSE 'cancelled'
  END::"encounter_status",
  coalesce(vc."started_at", vc."created_at"),
  vc."ended_at",
  vc."id",
  'video_call',
  vc."started_by_id",
  nullif(btrim(concat_ws(' ', u."first_name", u."last_name")), ''),
  vc."created_at",
  vc."updated_at"
FROM "video_call_sessions" vc
LEFT JOIN "users" u ON u."id" = vc."started_by_id";--> statement-breakpoint
-- 3. Transcript notes point at their call's visit (same patient only).
UPDATE "notes" n
SET "encounter_id" = e."id"
FROM "patient_encounters" e
WHERE n."note_type" = 'patient_call'
  AND n."encounter_id" IS NULL
  AND e."video_call_session_id" IS NOT NULL
  AND e."video_call_session_id"::text = (n."content" ->> 'videoCallSessionId')
  AND e."patient_id" = n."patient_id";--> statement-breakpoint
-- 4. Old `visits` rows (lib/visits/legacy.ts planLegacyVisit): one finished in-person visit with
-- the old row's id, plus one observation per filled column. No units: the old table stored none.
INSERT INTO "patient_encounters" ("id", "patient_id", "class", "status", "start_at", "source", "created_at", "updated_at")
SELECT v."id", v."patient_id", 'AMB', 'finished', v."visit_date", 'legacy_visits', v."created_at", v."updated_at"
FROM "visits" v;--> statement-breakpoint
INSERT INTO "patient_observations" ("id", "patient_id", "encounter_id", "category", "code_system", "code", "code_display", "text", "value_num", "value_text", "components", "effective_at", "status", "source", "created_at", "updated_at")
SELECT
  uuid_generate_v5('2683c2d8-151d-4ea2-b4b6-685124015b3d'::uuid, lower(v."id"::text) || ':legacy-visit:' || c.col),
  v."patient_id",
  v."id",
  c.category::"observation_category",
  CASE WHEN c.code IS NULL THEN NULL ELSE 'http://loinc.org' END,
  c.code,
  c.display,
  c.label,
  c.num,
  CASE WHEN bp.m IS NULL THEN c.txt END,
  CASE WHEN bp.m IS NOT NULL THEN jsonb_build_array(
    jsonb_build_object('code', '8480-6', 'value', bp.m[1]::numeric, 'unit', 'mm[Hg]'),
    jsonb_build_object('code', '8462-4', 'value', bp.m[2]::numeric, 'unit', 'mm[Hg]')
  ) END,
  v."visit_date",
  'final',
  'legacy_visits',
  v."created_at",
  v."updated_at"
FROM "visits" v
CROSS JOIN LATERAL (VALUES
  ('temp', 'vital_signs', '8310-5', 'Body temperature', 'Temperature', pg_temp.fl_num(v."temp"), NULL::text),
  ('blood_pressure', 'vital_signs', '85354-9', 'Blood pressure panel with all children optional', 'Blood pressure', NULL, pg_temp.fl_trim(v."blood_pressure")),
  ('hba1c', 'laboratory', '4548-4', 'Hemoglobin A1c/Hemoglobin.total in Blood', 'HbA1c', pg_temp.fl_num(v."hba1c"), NULL),
  ('albumin', 'laboratory', '1751-7', 'Albumin [Mass/volume] in Serum or Plasma', 'Albumin', pg_temp.fl_num(v."albumin"), NULL),
  ('s_protein', 'laboratory', '2885-2', 'Protein [Mass/volume] in Serum or Plasma', 'Total protein', pg_temp.fl_num(v."s_protein"), NULL),
  ('crp', 'laboratory', '1988-5', 'C reactive protein [Mass/volume] in Serum or Plasma', 'CRP', pg_temp.fl_num(v."crp"), NULL),
  ('esr', 'laboratory', '4537-7', 'Erythrocyte sedimentation rate by Westergren method', 'ESR', pg_temp.fl_num(v."esr"), NULL),
  ('hgb_hct', 'laboratory', NULL, NULL, 'Hgb/Hct', pg_temp.fl_num(v."hgb_hct"), NULL),
  ('wbc', 'laboratory', '6690-2', 'Leukocytes [#/volume] in Blood by Automated count', 'WBC', pg_temp.fl_num(v."wbc"), NULL),
  ('platelets', 'laboratory', '777-3', 'Platelets [#/volume] in Blood by Automated count', 'Platelets', pg_temp.fl_num(v."platelets"), NULL),
  ('pt', 'laboratory', '5902-2', 'Prothrombin time (PT)', 'PT', pg_temp.fl_num(v."pt"), NULL),
  ('ptt', 'laboratory', '14979-9', 'aPTT in Platelet poor plasma by Coagulation assay', 'PTT', pg_temp.fl_num(v."ptt"), NULL),
  ('inr', 'laboratory', '6301-6', 'INR in Platelet poor plasma by Coagulation assay', 'INR', pg_temp.fl_num(v."inr"), NULL),
  ('alk_phos', 'laboratory', '6768-6', 'Alkaline phosphatase [Enzymatic activity/volume] in Serum or Plasma', 'Alk phos', pg_temp.fl_num(v."alk_phos"), NULL),
  ('ast', 'laboratory', '1920-8', 'Aspartate aminotransferase [Enzymatic activity/volume] in Serum or Plasma', 'AST', pg_temp.fl_num(v."ast"), NULL),
  ('alt', 'laboratory', '1742-6', 'Alanine aminotransferase [Enzymatic activity/volume] in Serum or Plasma', 'ALT', pg_temp.fl_num(v."alt"), NULL),
  ('type_and_screen', 'laboratory', '882-1', 'ABO and Rh group [Type] in Blood', 'Type and screen', NULL, pg_temp.fl_trim(v."type_and_screen")),
  ('covid_test', 'laboratory', '94500-6', 'SARS-CoV-2 (COVID-19) RNA [Presence] in Respiratory system specimen by NAA with probe detection', 'COVID-19 test', NULL,
    CASE v."covid_test"::text WHEN 'pos' THEN 'Positive' WHEN 'neg' THEN 'Negative' END),
  ('urinalysis', 'laboratory', '24356-8', 'Urinalysis complete panel - Urine', 'Urinalysis', NULL, pg_temp.fl_trim(v."urinalysis"))
) AS c(col, category, code, display, label, num, txt)
CROSS JOIN LATERAL (
  SELECT CASE WHEN c.col = 'blood_pressure'
    THEN regexp_match(c.txt, '^([0-9]{2,3}(?:\.[0-9]+)?)[ \t]*/[ \t]*([0-9]{2,3}(?:\.[0-9]+)?)$')
  END AS m
) bp
WHERE c.num IS NOT NULL OR c.txt IS NOT NULL;--> statement-breakpoint
-- 5. The old table and its type: no release reads them (Q87).
ALTER TABLE "visits" DISABLE ROW LEVEL SECURITY;--> statement-breakpoint
DROP TABLE "visits" CASCADE;--> statement-breakpoint
DROP TYPE "public"."covid_test";--> statement-breakpoint
-- 6. Visits and observations sync to phones in the `clinical_lists` bucket (Q88). Same guard as
-- 0020/0057, one table per block so one already published doesn't skip the other. The
-- publication name matches POWERSYNC_PUBLICATION (default: powersync_publication).
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE patient_encounters;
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
  ALTER PUBLICATION powersync_publication ADD TABLE patient_observations;
EXCEPTION WHEN undefined_object THEN
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  NULL;
WHEN SQLSTATE '55000' THEN
  NULL;
END $$;
