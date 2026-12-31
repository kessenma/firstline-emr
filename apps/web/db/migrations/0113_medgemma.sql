CREATE TABLE "medgemma_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"runs_on" varchar(20) DEFAULT 'own_machine' NOT NULL,
	"schedule_hours" integer DEFAULT 1 NOT NULL,
	"suggest_now_fast" boolean DEFAULT false NOT NULL,
	"triage_specialty_on" boolean DEFAULT true NOT NULL,
	"hide_buttons" boolean DEFAULT false NOT NULL,
	"next_run_at" timestamp with time zone,
	"run_requested_at" timestamp with time zone,
	"running_since" timestamp with time zone,
	"last_run_at" timestamp with time zone,
	"last_run_finished_at" timestamp with time zone,
	"last_run_count" integer,
	"last_run_ms" integer,
	"last_error" varchar(300),
	"last_error_at" timestamp with time zone,
	"last_postponed_at" timestamp with time zone,
	"last_postponed_detail" varchar(200),
	"waited_notice_on" varchar(10),
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medgemma_suggestions" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"request" varchar(40) NOT NULL,
	"patient_id" uuid NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"state" varchar(20) NOT NULL,
	"why" varchar(20),
	"suggestions" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"reason" text,
	"confidence" integer,
	"model" varchar(200),
	"runs_on" varchar(20),
	"source" varchar(20) NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"duration_ms" integer,
	"made_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" varchar(20),
	"outcome_specialty" text,
	"outcome_by" uuid,
	"outcome_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "medgemma_settings" ADD CONSTRAINT "medgemma_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medgemma_suggestions" ADD CONSTRAINT "medgemma_suggestions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "medgemma_suggestions" ADD CONSTRAINT "medgemma_suggestions_outcome_by_users_id_fk" FOREIGN KEY ("outcome_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "medgemma_suggestions_patient_idx" ON "medgemma_suggestions" USING btree ("patient_id","made_at");--> statement-breakpoint
CREATE INDEX "medgemma_suggestions_request_outcome_idx" ON "medgemma_suggestions" USING btree ("request","outcome");--> statement-breakpoint
-- MedGemma: the record of suggestions in demo spaces (db/migrations/medgemma.sql).
--
-- docs/features/medgemma/README.md (D8). Applied by the medgemma migration and, on a fresh
-- install, after the baseline and after demo_spaces.sql (scripts/check-migrations.ts
-- POST_BASELINE_FILES). Idempotent. It makes one trigger and writes no row.
--
-- On a demo server a suggestion takes its patient's space, like every chart row
-- (demo_space_from_patient, demo_spaces.sql).

CREATE OR REPLACE TRIGGER space_from_patient
  BEFORE INSERT OR UPDATE OF patient_id, demo_space ON medgemma_suggestions
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_patient();
