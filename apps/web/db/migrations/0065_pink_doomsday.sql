CREATE TABLE "fhir_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"singleton" boolean DEFAULT true NOT NULL,
	"base_url" text NOT NULL,
	"private_network" boolean DEFAULT false NOT NULL,
	"server_software" text,
	"server_version" text,
	"fhir_version" text,
	"capabilities" jsonb,
	"pull_client_id" text,
	"pull_key_id" text,
	"pull_private_key_enc" text,
	"pull_public_jwk" jsonb,
	"send_client_id" text,
	"send_client_secret_enc" text,
	"refresh_token_enc" text,
	"refresh_token_expires_at" timestamp with time zone,
	"granted_scopes" text,
	"send_signed_in_as" text,
	"document_category" text DEFAULT 'medical_record' NOT NULL,
	"last_pull_at" timestamp with time zone,
	"last_send_at" timestamp with time zone,
	"last_ok_at" timestamp with time zone,
	"last_error" text,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fhir_connections" ADD CONSTRAINT "fhir_connections_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fhir_connections_singleton" ON "fhir_connections" USING btree ("singleton");