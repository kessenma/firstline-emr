CREATE TABLE "sign_in_limits" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" varchar(20) NOT NULL,
	"failures" integer DEFAULT 0 NOT NULL,
	"blocked_until" timestamp with time zone,
	"window_started_at" timestamp with time zone,
	"last_failure_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "sign_in_limits_expires_at_idx" ON "sign_in_limits" USING btree ("expires_at");