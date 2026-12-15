-- gate: allow-auto-apply — additive. The UPDATEs fill the new record numbers and rewrite the six
-- old history columns as summaries of the list rows created from them just above (same lines,
-- one per line). Nothing is dropped; the old release keeps working during a deploy.
CREATE TYPE "public"."list_item_kind" AS ENUM('problem', 'surgery', 'family_history', 'allergy', 'medication');--> statement-breakpoint
CREATE TYPE "public"."list_item_source" AS ENUM('clinician', 'patient', 'legacy_text', 'legacy_app', 'import');--> statement-breakpoint
CREATE TYPE "public"."list_item_status" AS ENUM('active', 'inactive', 'entered_in_error');--> statement-breakpoint
ALTER TYPE "public"."patient_gender" ADD VALUE 'Other';--> statement-breakpoint
ALTER TYPE "public"."patient_gender" ADD VALUE 'Prefer not to say';--> statement-breakpoint
CREATE SEQUENCE "public"."patients_mrn_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "code_concepts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"system" text NOT NULL,
	"code" varchar(64) NOT NULL,
	"display" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "patient_list_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" "list_item_kind" NOT NULL,
	"text" text NOT NULL,
	"code_system" text,
	"code" varchar(64),
	"code_display" text,
	"status" "list_item_status" DEFAULT 'active' NOT NULL,
	"start_date" date,
	"end_date" date,
	"reaction" varchar(255),
	"severity" varchar(16),
	"dose_text" varchar(255),
	"relation" varchar(255),
	"note" text,
	"source" "list_item_source" DEFAULT 'clinician' NOT NULL,
	"recorded_by_id" uuid,
	"recorded_by_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
-- Record numbers for existing patients in creation order, then the sequence takes over.
ALTER TABLE "patients" ADD COLUMN "mrn" integer;--> statement-breakpoint
UPDATE "patients" p SET "mrn" = r.n
FROM (SELECT "id", row_number() OVER (ORDER BY "created_at", "id") AS n FROM "patients") r
WHERE r."id" = p."id";--> statement-breakpoint
SELECT setval('patients_mrn_seq', COALESCE((SELECT max("mrn") FROM "patients"), 0) + 1, false);--> statement-breakpoint
ALTER TABLE "patients" ALTER COLUMN "mrn" SET DEFAULT nextval('patients_mrn_seq');--> statement-breakpoint
ALTER TABLE "patient_list_items" ADD CONSTRAINT "patient_list_items_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_list_items" ADD CONSTRAINT "patient_list_items_recorded_by_id_users_id_fk" FOREIGN KEY ("recorded_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "code_concepts_system_code_unique" ON "code_concepts" USING btree ("system","code");--> statement-breakpoint
CREATE INDEX "code_concepts_display_search_idx" ON "code_concepts" USING gin (to_tsvector('simple', "display"));--> statement-breakpoint
CREATE INDEX "patient_list_items_patient_kind_idx" ON "patient_list_items" USING btree ("patient_id","kind");--> statement-breakpoint
CREATE INDEX "patient_list_items_updated_at_idx" ON "patient_list_items" USING btree ("updated_at");--> statement-breakpoint
ALTER TABLE "patients" ADD CONSTRAINT "patients_mrn_unique" UNIQUE("mrn");--> statement-breakpoint
-- Keep any ICD-10 rows the old table held (OpenEMR plan, D16). icd10_codes is dropped in Phase 5b.
INSERT INTO "code_concepts" ("system", "code", "display", "created_at", "updated_at")
SELECT DISTINCT ON ("code") 'http://hl7.org/fhir/sid/icd-10-cm', "code", "description", "created_at", "updated_at"
FROM "icd10_codes" ORDER BY "code", "created_at"
ON CONFLICT ("system", "code") DO NOTHING;--> statement-breakpoint
-- Old free-text history becomes list rows: split on newline and ";", trimmed; a line that
-- repeats an earlier one of the same kind (ignoring case and spacing, across both medicine
-- columns, current first) is dropped; "No allergies"-style text becomes the "no known
-- allergies" row. Same rule as planLegacyItems (apps/web/lib/clinical/bridge.ts), which restore
-- and the old-app bridge use.
INSERT INTO "patient_list_items"
  ("patient_id", "kind", "text", "code_system", "code", "code_display", "status", "source", "created_at", "updated_at")
SELECT x.patient_id, x.kind::"list_item_kind",
  CASE WHEN x.nka THEN 'No known allergies' ELSE x.line END,
  CASE WHEN x.nka THEN 'http://hl7.org/fhir/uv/ips/CodeSystem/absent-unknown-uv-ips' END,
  CASE WHEN x.nka THEN 'no-known-allergies' END,
  CASE WHEN x.nka THEN 'No known allergies' END,
  CASE WHEN x.nka THEN 'active' ELSE x.status END::"list_item_status",
  'legacy_text', x.created_at, x.created_at
FROM (
  SELECT DISTINCT ON (y.patient_id, y.kind, y.dedupe_key) y.*
  FROM (
    SELECT p."id" AS patient_id, c.col, c.kind, c.status, c.ord, l.line, l.n,
      (c.col = 'allergies' AND lower(regexp_replace(l.line, '\s+', ' ', 'g'))
        IN ('no allergies', 'none', 'no known allergies', 'nka', 'nkda')) AS nka,
      COALESCE(p."created_at", now()) + ((c.ord * 100000 + l.n) * interval '1 millisecond') AS created_at,
      CASE WHEN c.col = 'allergies' AND lower(regexp_replace(l.line, '\s+', ' ', 'g'))
        IN ('no allergies', 'none', 'no known allergies', 'nka', 'nkda') THEN E'\\nka'
        ELSE lower(regexp_replace(l.line, '\s+', ' ', 'g')) END AS dedupe_key
    FROM "patients" p
    CROSS JOIN LATERAL (VALUES
      ('pmhx', p."pmhx", 'problem', 'active', 1),
      ('pshx', p."pshx", 'surgery', 'active', 2),
      ('famhx', p."famhx", 'family_history', 'active', 3),
      ('allergies', p."allergies", 'allergy', 'active', 4),
      ('current_meds', p."current_meds", 'medication', 'active', 5),
      ('prev_meds', p."prev_meds", 'medication', 'inactive', 6)
    ) AS c(col, txt, kind, status, ord)
    CROSS JOIN LATERAL (
      SELECT regexp_replace(t.raw, '^\s+|\s+$', '', 'g') AS line, t.n
      FROM regexp_split_to_table(c.txt, E'\r\n|\n|\r|;') WITH ORDINALITY AS t(raw, n)
    ) AS l
    WHERE c.txt IS NOT NULL AND l.line <> ''
  ) y
  ORDER BY y.patient_id, y.kind, y.dedupe_key, y.ord, y.n
) x;--> statement-breakpoint
-- The old columns now hold the summary of the rows (summarize() in @firstline/shared/clinical).
UPDATE "patients" p SET
  "pmhx" = (SELECT string_agg(i."text", E'\n' ORDER BY i."created_at") FROM "patient_list_items" i
            WHERE i."patient_id" = p."id" AND i."kind" = 'problem' AND i."status" = 'active'),
  "pshx" = (SELECT string_agg(i."text", E'\n' ORDER BY i."created_at") FROM "patient_list_items" i
            WHERE i."patient_id" = p."id" AND i."kind" = 'surgery' AND i."status" = 'active'),
  "famhx" = (SELECT string_agg(i."text", E'\n' ORDER BY i."created_at") FROM "patient_list_items" i
             WHERE i."patient_id" = p."id" AND i."kind" = 'family_history' AND i."status" = 'active'),
  "allergies" = (SELECT string_agg(CASE WHEN i."code" = 'no-known-allergies' THEN 'No allergies' ELSE i."text" END,
                   E'\n' ORDER BY i."created_at") FROM "patient_list_items" i
                 WHERE i."patient_id" = p."id" AND i."kind" = 'allergy' AND i."status" = 'active'),
  "current_meds" = (SELECT string_agg(i."text", E'\n' ORDER BY i."created_at") FROM "patient_list_items" i
                    WHERE i."patient_id" = p."id" AND i."kind" = 'medication' AND i."status" = 'active'),
  "prev_meds" = (SELECT string_agg(i."text", E'\n' ORDER BY i."created_at") FROM "patient_list_items" i
                 WHERE i."patient_id" = p."id" AND i."kind" = 'medication' AND i."status" = 'inactive')
WHERE p."pmhx" IS NOT NULL OR p."pshx" IS NOT NULL OR p."famhx" IS NOT NULL
   OR p."allergies" IS NOT NULL OR p."current_meds" IS NOT NULL OR p."prev_meds" IS NOT NULL;