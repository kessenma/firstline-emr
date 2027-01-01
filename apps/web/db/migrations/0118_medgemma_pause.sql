ALTER TABLE "medgemma_settings" ADD COLUMN "hold_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "medgemma_settings" ADD COLUMN "hold_reason" varchar(80);--> statement-breakpoint
ALTER TABLE "medgemma_settings" ADD COLUMN "hold_commit" varchar(40);--> statement-breakpoint
ALTER TABLE "medgemma_settings" ADD COLUMN "paused_reason" varchar(20);