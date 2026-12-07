CREATE TABLE "staff_confirmations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"kind" varchar(30) NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"match_number" smallint NOT NULL,
	"choices" jsonb NOT NULL,
	"context" jsonb NOT NULL,
	"login_token_hash" varchar(64),
	"delivery_id" uuid,
	"reason" varchar(20),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"decided_at" timestamp with time zone,
	"decided_via" varchar(20)
);
--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD COLUMN "callback_buttons" jsonb;--> statement-breakpoint
ALTER TABLE "staff_bot_settings" ADD COLUMN "sign_in_approval" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "staff_confirmations" ADD CONSTRAINT "staff_confirmations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "staff_confirmations_user_idx" ON "staff_confirmations" USING btree ("user_id","created_at");