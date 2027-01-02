CREATE TABLE "mission_drug_report_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"report_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"ip_hash" text,
	"what" varchar(16) NOT NULL,
	"earlier" jsonb
);
--> statement-breakpoint
CREATE TABLE "mission_drug_reports" (
	"demo_space" uuid,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"mission_id" uuid,
	"scope_key" varchar(40) NOT NULL,
	"link_hash" text NOT NULL,
	"code_hash" text NOT NULL,
	"code_salt" text NOT NULL,
	"for_name" varchar(120) NOT NULL,
	"for_role" varchar(80),
	"made_by_id" uuid,
	"made_by_name" text,
	"made_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"consecutive_failures" integer DEFAULT 0 NOT NULL,
	"lifetime_failures" integer DEFAULT 0 NOT NULL,
	"retry_after" timestamp with time zone,
	"lines" jsonb,
	"sender_name" varchar(120),
	"sender_role" varchar(80),
	"sent_at" timestamp with time zone,
	"send_count" integer DEFAULT 0 NOT NULL,
	"taken" jsonb,
	"state" varchar(16) DEFAULT 'open' NOT NULL,
	"reviewed_by_id" uuid,
	"reviewed_by_name" text,
	"reviewed_at" timestamp with time zone,
	CONSTRAINT "mission_drug_reports_link" UNIQUE("link_hash")
);
--> statement-breakpoint
ALTER TABLE "mission_drug_report_attempts" ADD CONSTRAINT "mission_drug_report_attempts_report_id_mission_drug_reports_id_fk" FOREIGN KEY ("report_id") REFERENCES "public"."mission_drug_reports"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_reports" ADD CONSTRAINT "mission_drug_reports_mission_id_missions_id_fk" FOREIGN KEY ("mission_id") REFERENCES "public"."missions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_reports" ADD CONSTRAINT "mission_drug_reports_made_by_id_users_id_fk" FOREIGN KEY ("made_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mission_drug_reports" ADD CONSTRAINT "mission_drug_reports_reviewed_by_id_users_id_fk" FOREIGN KEY ("reviewed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mission_drug_report_attempts_report_idx" ON "mission_drug_report_attempts" USING btree ("report_id","at");--> statement-breakpoint
CREATE INDEX "mission_drug_report_attempts_ip_idx" ON "mission_drug_report_attempts" USING btree ("ip_hash","at");--> statement-breakpoint
CREATE INDEX "mission_drug_reports_scope_idx" ON "mission_drug_reports" USING btree ("scope_key","made_at");