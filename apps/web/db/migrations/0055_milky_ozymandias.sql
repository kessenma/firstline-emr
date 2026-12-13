CREATE TYPE "public"."fhir_job_kind" AS ENUM('export_all', 'import_file', 'pull', 'send');--> statement-breakpoint
CREATE TYPE "public"."fhir_job_status" AS ENUM('queued', 'running', 'awaiting_confirmation', 'applying', 'done', 'failed', 'cancelled', 'undone');--> statement-breakpoint
CREATE TABLE "fhir_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "fhir_job_kind" NOT NULL,
	"status" "fhir_job_status" DEFAULT 'queued' NOT NULL,
	"cursor" jsonb,
	"counts" jsonb,
	"report" jsonb,
	"options" jsonb,
	"file_key" text,
	"file_name" text,
	"file_size" integer,
	"connection_id" uuid,
	"created_by_id" uuid,
	"error" text,
	"steps" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "imported_practitioners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_system" text NOT NULL,
	"source_id" text NOT NULL,
	"name" text NOT NULL,
	"role" text,
	"email" text,
	"phone" text,
	"record_count" integer DEFAULT 0 NOT NULL,
	"linked_user_id" uuid,
	"created_by_job_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fhir_jobs" ADD CONSTRAINT "fhir_jobs_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "imported_practitioners" ADD CONSTRAINT "imported_practitioners_linked_user_id_users_id_fk" FOREIGN KEY ("linked_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fhir_jobs_status_idx" ON "fhir_jobs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "fhir_jobs_created_idx" ON "fhir_jobs" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "imported_practitioners_source_unique" ON "imported_practitioners" USING btree ("source_system","source_id");--> statement-breakpoint
CREATE INDEX "imported_practitioners_job_idx" ON "imported_practitioners" USING btree ("created_by_job_id");