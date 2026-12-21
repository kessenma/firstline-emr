CREATE TABLE "chart_access_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"patient_id" uuid NOT NULL,
	"action" varchar(16) NOT NULL,
	"source" varchar(8) NOT NULL,
	"reason" text,
	"occurred_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"client_event_id" varchar(64)
);
--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "chart_access_retention_days" integer;--> statement-breakpoint
CREATE INDEX "chart_access_log_patient_idx" ON "chart_access_log" USING btree ("patient_id","occurred_at");--> statement-breakpoint
CREATE INDEX "chart_access_log_user_idx" ON "chart_access_log" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "chart_access_log_occurred_idx" ON "chart_access_log" USING btree ("occurred_at");--> statement-breakpoint
CREATE UNIQUE INDEX "chart_access_log_client_event_idx" ON "chart_access_log" USING btree ("user_id","client_event_id") WHERE "chart_access_log"."client_event_id" IS NOT NULL;--> statement-breakpoint
-- The record is append-only (same SQL as chart_access_log_append_only.sql, which a fresh
-- install applies after the baseline): no change, and no removal except by the retention sweep or the
-- demo reset, which set firstline.chart_access_purge = 'on' for their own transaction.
CREATE OR REPLACE FUNCTION "chart_access_log_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('firstline.chart_access_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'chart_access_log is append-only (%)', TG_OP;
END;
$$;--> statement-breakpoint
CREATE OR REPLACE TRIGGER "chart_access_log_append_only"
  BEFORE UPDATE OR DELETE ON "chart_access_log"
  FOR EACH ROW EXECUTE FUNCTION "chart_access_log_append_only"();
