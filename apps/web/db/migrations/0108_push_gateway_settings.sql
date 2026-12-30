CREATE TABLE "push_gateway_settings" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"gateway_url" text,
	"install_id" varchar(64),
	"key_encrypted" text,
	"key_iv" varchar(32),
	"key_tag" varchar(32),
	"registered_at" timestamp with time zone,
	"challenge_token" varchar(128),
	"challenge_expires_at" timestamp with time zone,
	"last_check_at" timestamp with time zone,
	"last_check_ok" boolean,
	"last_check_detail" varchar(200),
	"last_problem" varchar(40),
	"last_problem_detail" varchar(200),
	"last_problem_at" timestamp with time zone,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "push_gateway_settings" ADD CONSTRAINT "push_gateway_settings_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;