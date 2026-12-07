CREATE TABLE "notification_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"channel" varchar(20) DEFAULT 'staff_bot' NOT NULL,
	"user_id" uuid NOT NULL,
	"notification_id" uuid,
	"kind" varchar(40) NOT NULL,
	"dedupe_key" varchar(200),
	"collapse_key" varchar(200),
	"priority" smallint DEFAULT 1 NOT NULL,
	"text" text,
	"button_url" varchar(500),
	"target_path" varchar(500),
	"button_label" varchar(64),
	"silent" boolean DEFAULT false NOT NULL,
	"action" varchar(10) DEFAULT 'send' NOT NULL,
	"target_delivery_id" uuid,
	"status" varchar(12) DEFAULT 'pending' NOT NULL,
	"drop_reason" varchar(20),
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"locked_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"chat_id" bigint,
	"provider_message_id" bigint,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	CONSTRAINT "notification_deliveries_dedupe_key_unique" UNIQUE("dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "patient_message_notices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chat_id" varchar(255) NOT NULL,
	"user_id" uuid NOT NULL,
	"notified_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "staff_bot_link_tokens" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"token_hash" varchar(64) NOT NULL,
	"code_hash" varchar(64) NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"claimed_at" timestamp with time zone,
	"telegram_user_id" bigint,
	"chat_id" bigint,
	"telegram_username" varchar(64),
	"telegram_first_name" varchar(128),
	"bot_id" bigint,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_bot_link_tokens_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "staff_bot_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"telegram_user_id" bigint NOT NULL,
	"chat_id" bigint NOT NULL,
	"telegram_username" varchar(64),
	"telegram_first_name" varchar(128),
	"bot_id" bigint NOT NULL,
	"status" varchar(20) DEFAULT 'active' NOT NULL,
	"confirmed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_delivery_at" timestamp with time zone,
	"last_error" text,
	"last_error_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "staff_bot_links_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "staff_bot_links_telegram_user_id_unique" UNIQUE("telegram_user_id")
);
--> statement-breakpoint
CREATE TABLE "staff_bot_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"mode" varchar(20),
	"detail_level" varchar(20) DEFAULT 'minimal' NOT NULL,
	"quiet_hours_behavior" varchar(10) DEFAULT 'drop' NOT NULL,
	"calls_enabled" boolean DEFAULT false NOT NULL,
	"org_display_name" varchar(200),
	"updated_by" uuid,
	"bot_id" bigint,
	"bot_username" varchar(64),
	"bot_token_hint" varchar(16),
	"bot_heartbeat_at" timestamp with time zone,
	"bot_last_error" text,
	"bot_last_error_at" timestamp with time zone,
	"apns_configured" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_notification_id_notifications_id_fk" FOREIGN KEY ("notification_id") REFERENCES "public"."notifications"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_message_notices" ADD CONSTRAINT "patient_message_notices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_bot_link_tokens" ADD CONSTRAINT "staff_bot_link_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_bot_links" ADD CONSTRAINT "staff_bot_links_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "staff_bot_settings" ADD CONSTRAINT "staff_bot_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notification_deliveries_queue_idx" ON "notification_deliveries" USING btree ("status","priority","next_attempt_at");--> statement-breakpoint
CREATE INDEX "notification_deliveries_user_idx" ON "notification_deliveries" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "notification_deliveries_collapse_idx" ON "notification_deliveries" USING btree ("collapse_key");--> statement-breakpoint
CREATE INDEX "notification_deliveries_created_idx" ON "notification_deliveries" USING btree ("created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "patient_message_notices_chat_user_idx" ON "patient_message_notices" USING btree ("chat_id","user_id");--> statement-breakpoint
CREATE INDEX "staff_bot_link_tokens_user_idx" ON "staff_bot_link_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "staff_bot_link_tokens_code_idx" ON "staff_bot_link_tokens" USING btree ("code_hash");--> statement-breakpoint
CREATE INDEX "staff_bot_links_status_idx" ON "staff_bot_links" USING btree ("status");
