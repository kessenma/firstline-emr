CREATE TABLE "data_exchange_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"action" varchar(32) NOT NULL,
	"outcome" varchar(16) DEFAULT 'succeeded' NOT NULL,
	"user_id" uuid,
	"user_name" text,
	"connection_id" uuid,
	"job_id" uuid,
	"counts" jsonb,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "external_identifiers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"resource_type" varchar(64) NOT NULL,
	"local_id" uuid NOT NULL,
	"system" text NOT NULL,
	"external_id" text NOT NULL,
	"external_alt_id" text,
	"external_version" text,
	"created_by_job_id" uuid,
	"last_synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "data_exchange_log" ADD CONSTRAINT "data_exchange_log_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "data_exchange_log_created_idx" ON "data_exchange_log" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "data_exchange_log_action_idx" ON "data_exchange_log" USING btree ("action");--> statement-breakpoint
CREATE UNIQUE INDEX "external_identifiers_local_unique" ON "external_identifiers" USING btree ("resource_type","local_id","system");--> statement-breakpoint
CREATE UNIQUE INDEX "external_identifiers_external_unique" ON "external_identifiers" USING btree ("system","resource_type","external_id");--> statement-breakpoint
CREATE INDEX "external_identifiers_job_idx" ON "external_identifiers" USING btree ("created_by_job_id");