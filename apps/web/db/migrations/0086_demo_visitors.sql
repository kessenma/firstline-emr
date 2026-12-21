CREATE TABLE "demo_visitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key_hash" varchar(64),
	"role" varchar(16) NOT NULL,
	"ip_hash" varchar(32),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"left_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "demo_visitor_id" uuid;--> statement-breakpoint
ALTER TABLE "demo_state" ADD COLUMN "ip_key" varchar(64);--> statement-breakpoint
ALTER TABLE "demo_state" ADD COLUMN "ip_key_day" date;--> statement-breakpoint
CREATE UNIQUE INDEX "demo_visitors_key_role_idx" ON "demo_visitors" USING btree ("key_hash","role") WHERE "demo_visitors"."key_hash" is not null;--> statement-breakpoint
CREATE INDEX "demo_visitors_ip_created_idx" ON "demo_visitors" USING btree ("ip_hash","created_at");--> statement-breakpoint
CREATE INDEX "demo_visitors_last_seen_idx" ON "demo_visitors" USING btree ("last_seen_at");--> statement-breakpoint
CREATE INDEX "users_demo_visitor_id_idx" ON "users" USING btree ("demo_visitor_id");