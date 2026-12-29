ALTER TABLE "staff_sessions" ADD COLUMN "app_platform" varchar(8);--> statement-breakpoint
ALTER TABLE "staff_sessions" ADD COLUMN "app_build" integer;--> statement-breakpoint
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_app_platform_check" CHECK ("staff_sessions"."app_platform" in ('ios', 'android'));