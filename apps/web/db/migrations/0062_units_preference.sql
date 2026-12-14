ALTER TABLE "patients" ADD COLUMN "height_value" numeric;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "height_unit" varchar(32);--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "weight_value" numeric;--> statement-breakpoint
ALTER TABLE "patients" ADD COLUMN "weight_unit" varchar(32);--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN "unit_system" varchar(10) DEFAULT 'metric' NOT NULL;