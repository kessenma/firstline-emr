CREATE TABLE "demo_state" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"seed_version" varchar(64) NOT NULL,
	"seeded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_reset_at" timestamp with time zone,
	"last_activity_at" timestamp with time zone,
	"entries_today" integer DEFAULT 0 NOT NULL,
	"entries_day" date,
	CONSTRAINT "demo_state_single_row" CHECK ("demo_state"."id" = 1)
);
