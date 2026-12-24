ALTER TABLE "user_settings" ADD COLUMN "number_format" varchar(10) DEFAULT 'point' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "date_format" varchar(10) DEFAULT 'month' NOT NULL;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "time_format" varchar(10) DEFAULT '24h' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "arabic_month_names" varchar(10) DEFAULT 'gulf' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "patient_languages_off" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "patient_consents" ADD COLUMN "draft_text" boolean DEFAULT false NOT NULL;