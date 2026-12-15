CREATE TABLE "fhir_auto_send" (
	"connection_id" uuid PRIMARY KEY NOT NULL,
	"mode" varchar(16) DEFAULT 'off' NOT NULL,
	"mission_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"on_since" timestamp with time zone,
	"start_choice" varchar(16),
	"start_job_id" uuid,
	"paused_reason" varchar(16),
	"paused_at" timestamp with time zone,
	"quiet_seconds" integer DEFAULT 900 NOT NULL,
	"max_wait_seconds" integer DEFAULT 3600 NOT NULL,
	"changed_by_id" uuid,
	"changed_at" timestamp with time zone,
	"retry_at" timestamp with time zone,
	"failures" integer DEFAULT 0 NOT NULL,
	"stuck_since" timestamp with time zone,
	"stuck_notified_at" timestamp with time zone,
	"scanned_until" timestamp with time zone,
	"lease_until" timestamp with time zone,
	"last_tick_at" timestamp with time zone,
	"ticker_seen_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fhir_outbox" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"state" varchar(24) DEFAULT 'waiting' NOT NULL,
	"first_changed_at" timestamp with time zone NOT NULL,
	"changed_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"locked_until" timestamp with time zone,
	"locked_by" varchar(48),
	"sent_through" timestamp with time zone,
	"last_sent_at" timestamp with time zone,
	"last_source" varchar(16),
	"last_result" jsonb,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "fhir_auto_send" ADD CONSTRAINT "fhir_auto_send_connection_id_fhir_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."fhir_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_auto_send" ADD CONSTRAINT "fhir_auto_send_changed_by_id_users_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_outbox" ADD CONSTRAINT "fhir_outbox_connection_id_fhir_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."fhir_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fhir_outbox" ADD CONSTRAINT "fhir_outbox_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "fhir_outbox_connection_patient_unique" ON "fhir_outbox" USING btree ("connection_id","patient_id");--> statement-breakpoint
CREATE INDEX "fhir_outbox_due_idx" ON "fhir_outbox" USING btree ("connection_id","state","due_at");--> statement-breakpoint
CREATE INDEX "fhir_outbox_patient_idx" ON "fhir_outbox" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "patients_updated_at_idx" ON "patients" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "rx_orders_updated_at_idx" ON "rx_orders" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "notes_updated_at_idx" ON "notes" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "med_orders_updated_at_idx" ON "med_orders" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "rx_order_items_updated_at_idx" ON "rx_order_items" USING btree ("updated_at");