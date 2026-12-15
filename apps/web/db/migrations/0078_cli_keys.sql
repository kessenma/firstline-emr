CREATE TABLE "cli_assertions" (
	"key_id" uuid NOT NULL,
	"jti" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "cli_assertions_key_id_jti_pk" PRIMARY KEY("key_id","jti")
);
--> statement-breakpoint
CREATE TABLE "cli_keys" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"public_jwk" jsonb,
	"fingerprint" text,
	"pair_handle" varchar(8),
	"pair_secret_hash" text,
	"pair_expires_at" timestamp with time zone,
	"pair_failures" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"expiry_notice_stage" smallint DEFAULT 0 NOT NULL,
	"rate_tokens" double precision DEFAULT 30 NOT NULL,
	"rate_at" timestamp with time zone,
	"created_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"paired_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"last_used_ip" text,
	"last_cli_version" varchar(32),
	"revoked_at" timestamp with time zone,
	"revoked_by_id" uuid,
	CONSTRAINT "cli_keys_scopes_known" CHECK ("cli_keys"."scopes" <@ ARRAY['export', 'import', 'openemr']::text[]),
	CONSTRAINT "cli_keys_expiry_notice_stage" CHECK ("cli_keys"."expiry_notice_stage" BETWEEN 0 AND 4)
);
--> statement-breakpoint
CREATE TABLE "cli_tokens" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"key_id" uuid NOT NULL,
	"scopes" text[] DEFAULT '{}'::text[] NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "data_exchange_log" ADD COLUMN "cli_key_id" uuid;--> statement-breakpoint
ALTER TABLE "fhir_jobs" ADD COLUMN "cli_key_id" uuid;--> statement-breakpoint
ALTER TABLE "fhir_jobs" ADD COLUMN "admin_notice_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cli_assertions" ADD CONSTRAINT "cli_assertions_key_id_cli_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."cli_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_keys" ADD CONSTRAINT "cli_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_keys" ADD CONSTRAINT "cli_keys_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_keys" ADD CONSTRAINT "cli_keys_revoked_by_id_users_id_fk" FOREIGN KEY ("revoked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cli_tokens" ADD CONSTRAINT "cli_tokens_key_id_cli_keys_id_fk" FOREIGN KEY ("key_id") REFERENCES "public"."cli_keys"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "cli_assertions_expires_idx" ON "cli_assertions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "cli_keys_user_idx" ON "cli_keys" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "cli_keys_pair_handle_unique" ON "cli_keys" USING btree ("pair_handle");--> statement-breakpoint
CREATE INDEX "cli_keys_expires_idx" ON "cli_keys" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "cli_tokens_key_idx" ON "cli_tokens" USING btree ("key_id","created_at");--> statement-breakpoint
CREATE INDEX "cli_tokens_expires_idx" ON "cli_tokens" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "data_exchange_log" ADD CONSTRAINT "data_exchange_log_cli_key_id_cli_keys_id_fk" FOREIGN KEY ("cli_key_id") REFERENCES "public"."cli_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_jobs" ADD CONSTRAINT "fhir_jobs_cli_key_id_cli_keys_id_fk" FOREIGN KEY ("cli_key_id") REFERENCES "public"."cli_keys"("id") ON DELETE set null ON UPDATE no action;