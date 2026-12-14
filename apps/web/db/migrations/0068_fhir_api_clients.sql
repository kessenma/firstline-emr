ALTER TYPE "public"."fhir_job_kind" ADD VALUE 'api_export';--> statement-breakpoint
CREATE TABLE "fhir_api_assertions" (
	"client_id" uuid NOT NULL,
	"jti" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "fhir_api_assertions_client_id_jti_pk" PRIMARY KEY("client_id","jti")
);
--> statement-breakpoint
CREATE TABLE "fhir_api_clients" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"contact" text,
	"jwks" jsonb,
	"jwks_url" text,
	"allow_private_address" boolean DEFAULT false NOT NULL,
	"resource_types" text[] DEFAULT '{}'::text[] NOT NULL,
	"bulk_allowed" boolean DEFAULT true NOT NULL,
	"patient_scope" varchar(16) DEFAULT 'missions' NOT NULL,
	"mission_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"rate_tokens" double precision DEFAULT 60 NOT NULL,
	"rate_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by_id" uuid,
	"last_used_at" timestamp with time zone,
	"last_token_at" timestamp with time zone,
	CONSTRAINT "fhir_api_clients_one_key_source" CHECK (("fhir_api_clients"."jwks" IS NULL) <> ("fhir_api_clients"."jwks_url" IS NULL)),
	CONSTRAINT "fhir_api_clients_patient_scope" CHECK ("fhir_api_clients"."patient_scope" IN ('all', 'missions'))
);
--> statement-breakpoint
CREATE TABLE "fhir_api_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"client_id" uuid NOT NULL,
	"scopes" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fhir_api_usage" (
	"client_id" uuid NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"interaction" varchar(16) NOT NULL,
	"resource_type" varchar(64) DEFAULT '-' NOT NULL,
	"requests" integer DEFAULT 0 NOT NULL,
	"resources" integer DEFAULT 0 NOT NULL,
	"refused" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "fhir_api_usage_client_id_hour_interaction_resource_type_pk" PRIMARY KEY("client_id","hour","interaction","resource_type")
);
--> statement-breakpoint
CREATE TABLE "fhir_deleted_resources" (
	"id" bigserial PRIMARY KEY NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"resource_id" text NOT NULL,
	"patient_id" uuid,
	"mission_id" uuid,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "data_exchange_log" ADD COLUMN "api_client_id" uuid;--> statement-breakpoint
ALTER TABLE "fhir_jobs" ADD COLUMN "api_client_id" uuid;--> statement-breakpoint
ALTER TABLE "fhir_api_assertions" ADD CONSTRAINT "fhir_api_assertions_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_api_clients" ADD CONSTRAINT "fhir_api_clients_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_api_clients" ADD CONSTRAINT "fhir_api_clients_revoked_by_id_users_id_fk" FOREIGN KEY ("revoked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_api_tokens" ADD CONSTRAINT "fhir_api_tokens_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_api_usage" ADD CONSTRAINT "fhir_api_usage_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fhir_api_assertions_expires_idx" ON "fhir_api_assertions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "fhir_api_tokens_client_idx" ON "fhir_api_tokens" USING btree ("client_id","created_at");--> statement-breakpoint
CREATE INDEX "fhir_api_tokens_expires_idx" ON "fhir_api_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "fhir_api_usage_hour_idx" ON "fhir_api_usage" USING btree ("hour");--> statement-breakpoint
CREATE INDEX "fhir_deleted_resources_deleted_idx" ON "fhir_deleted_resources" USING btree ("deleted_at");--> statement-breakpoint
CREATE INDEX "fhir_deleted_resources_mission_idx" ON "fhir_deleted_resources" USING btree ("mission_id","deleted_at");--> statement-breakpoint
CREATE INDEX "fhir_deleted_resources_resource_idx" ON "fhir_deleted_resources" USING btree ("resource_type","resource_id");--> statement-breakpoint
ALTER TABLE "data_exchange_log" ADD CONSTRAINT "data_exchange_log_api_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("api_client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_jobs" ADD CONSTRAINT "fhir_jobs_api_client_id_fhir_api_clients_id_fk" FOREIGN KEY ("api_client_id") REFERENCES "public"."fhir_api_clients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "fhir_jobs_api_client_idx" ON "fhir_jobs" USING btree ("api_client_id","status");