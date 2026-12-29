ALTER TABLE "missions" ADD COLUMN "kind" varchar(16) DEFAULT 'mission' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "work_style" varchar(16) DEFAULT 'missions' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "mission_word" varchar(16) DEFAULT 'mission' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "cycle_start_month" smallint DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "time_zone" varchar(64);--> statement-breakpoint
ALTER TABLE "missions" ADD CONSTRAINT "missions_kind_check" CHECK ("missions"."kind" in ('mission', 'program'));--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_work_style_check" CHECK ("organization_profile"."work_style" in ('missions', 'programs', 'both'));--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_mission_word_check" CHECK ("organization_profile"."mission_word" in ('mission', 'program', 'project', 'deployment', 'service'));--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_cycle_start_month_check" CHECK ("organization_profile"."cycle_start_month" between 1 and 12);