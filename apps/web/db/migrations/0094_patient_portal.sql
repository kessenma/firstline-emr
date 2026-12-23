CREATE TABLE "portal_code_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_message_meta" (
	"message_id" uuid PRIMARY KEY NOT NULL,
	"via" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_mission_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid NOT NULL,
	"mode" varchar(16) DEFAULT 'telegram' NOT NULL,
	"idle_minutes" integer,
	"max_hours" integer,
	"notice_choice" varchar(16),
	"notice_based_on" varchar(16),
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_notice_texts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"scope_key" varchar(40) NOT NULL,
	"language" varchar(16) NOT NULL,
	"text" text NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"first_event_at" timestamp with time zone DEFAULT now() NOT NULL,
	"event_count" integer DEFAULT 1 NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"telegram_message_id" bigint,
	"error_code" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_pairings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" char(6) NOT NULL,
	"browser_secret_hash" text NOT NULL,
	"device_label" varchar(80) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"chat_id" varchar(255),
	"patient_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "portal_patient_state" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"channel_choice" varchar(16),
	"choice_at" timestamp with time zone,
	"choice_via" varchar(8),
	"read_through" timestamp with time zone,
	"last_opened_at" timestamp with time zone,
	"last_doorbell_at" timestamp with time zone,
	"doorbell_state" varchar(8) DEFAULT 'ok' NOT NULL,
	"portal_reply_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "portal_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"patient_id" uuid NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"device_label" varchar(80) NOT NULL,
	"language" varchar(16),
	"idle_minutes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_visible_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"end_reason" varchar(32),
	CONSTRAINT "portal_sessions_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "portal_settings" (
	"id" varchar(8) PRIMARY KEY DEFAULT 'org' NOT NULL,
	"default_mode" varchar(16) DEFAULT 'telegram' NOT NULL,
	"idle_minutes" integer DEFAULT 30 NOT NULL,
	"max_hours" integer DEFAULT 12 NOT NULL,
	"notice_choice" varchar(16) DEFAULT 'plain' NOT NULL,
	"notice_based_on" varchar(16),
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "portal_settings_one_row" CHECK ("portal_settings"."id" = 'org')
);
--> statement-breakpoint
CREATE TABLE "portal_signin_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"patient_id" uuid NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "portal_signin_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "chart_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	"actor" varchar(16) NOT NULL,
	"actor_user_id" uuid,
	"actor_name" text,
	"via" varchar(16) NOT NULL,
	"target" varchar(16) NOT NULL,
	"target_id" uuid,
	"item_kind" varchar(32),
	"action" varchar(16) NOT NULL,
	"changes" jsonb DEFAULT '[]'::jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "portal_message_meta" ADD CONSTRAINT "portal_message_meta_message_id_telegram_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."telegram_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_mission_settings" ADD CONSTRAINT "portal_mission_settings_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_mission_settings" ADD CONSTRAINT "portal_mission_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_notice_texts" ADD CONSTRAINT "portal_notice_texts_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_notices" ADD CONSTRAINT "portal_notices_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_pairings" ADD CONSTRAINT "portal_pairings_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_patient_state" ADD CONSTRAINT "portal_patient_state_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_sessions" ADD CONSTRAINT "portal_sessions_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_settings" ADD CONSTRAINT "portal_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "portal_signin_links" ADD CONSTRAINT "portal_signin_links_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_changes" ADD CONSTRAINT "chart_changes_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_changes" ADD CONSTRAINT "chart_changes_actor_user_id_users_id_fk" FOREIGN KEY ("actor_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "portal_code_attempts_chat_idx" ON "portal_code_attempts" USING btree ("chat_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "portal_mission_settings_mission_idx" ON "portal_mission_settings" USING btree ("mission_id");--> statement-breakpoint
CREATE UNIQUE INDEX "portal_notice_texts_scope_language_idx" ON "portal_notice_texts" USING btree ("scope_key","language");--> statement-breakpoint
CREATE UNIQUE INDEX "portal_notices_pending_doorbell_idx" ON "portal_notices" USING btree ("patient_id") WHERE "portal_notices"."kind" = 'doorbell' AND "portal_notices"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "portal_notices_due_idx" ON "portal_notices" USING btree ("status","due_at");--> statement-breakpoint
CREATE UNIQUE INDEX "portal_pairings_live_code_idx" ON "portal_pairings" USING btree ("code") WHERE "portal_pairings"."status" IN ('pending', 'claimed');--> statement-breakpoint
CREATE UNIQUE INDEX "portal_patient_state_patient_idx" ON "portal_patient_state" USING btree ("patient_id");--> statement-breakpoint
CREATE INDEX "portal_sessions_live_patient_idx" ON "portal_sessions" USING btree ("patient_id") WHERE "portal_sessions"."ended_at" IS NULL;--> statement-breakpoint
CREATE INDEX "portal_signin_links_live_patient_idx" ON "portal_signin_links" USING btree ("patient_id") WHERE "portal_signin_links"."used_at" IS NULL AND "portal_signin_links"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX "chart_changes_patient_idx" ON "chart_changes" USING btree ("patient_id","occurred_at");--> statement-breakpoint
CREATE INDEX "chart_changes_target_idx" ON "chart_changes" USING btree ("target_id");--> statement-breakpoint
-- The patient portal's database objects that the baseline can't carry (docs/features/
-- patient-portal/contract.md → Tables). Same SQL as the end of migration 0094; a fresh install
-- applies this file right after the baseline (POST_BASELINE_FILES in scripts/check-migrations.ts).
-- Idempotent.
--
-- 1. The chart change record is append-only (db/schema/chartChanges.ts). An UPDATE is refused
--    unless it changes nothing recorded: the same values written again (a restore of rows
--    already here), or the foreign key clearing actor_user_id when the account is deleted
--    (actor_name keeps the name). Removing rows stays possible: the patient cascade and the
--    demo reset.
CREATE OR REPLACE FUNCTION "chart_changes_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'actor_user_id') = (to_jsonb(OLD) - 'actor_user_id')
     AND (NEW.actor_user_id IS NULL OR NEW.actor_user_id = OLD.actor_user_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'chart_changes is append-only (%)', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "chart_changes_append_only"
  BEFORE UPDATE ON "chart_changes"
  FOR EACH ROW EXECUTE FUNCTION "chart_changes_append_only"();
--> statement-breakpoint
-- 2. The organization's one settings row: every patient without a mission talks over Telegram,
--    as today (D19), sessions 30 minutes idle and 12 hours at most, the plain notice. A row
--    that is already there is left as it is.
INSERT INTO "portal_settings" ("id", "default_mode", "idle_minutes", "max_hours", "notice_choice")
VALUES ('org', 'telegram', 30, 12, 'plain')
ON CONFLICT DO NOTHING;
