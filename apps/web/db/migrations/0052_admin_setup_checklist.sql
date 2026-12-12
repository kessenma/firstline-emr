-- Migration: admin setup checklist
--
-- The steps an admin ticks by hand in the admin dashboard's setup checklist,
-- and whether the checklist is hidden. Server-only (not synced).
-- Plan: docs/features/admin-first-class-plan.md
--
-- Additive only, so it clears the deploy migration gate without a manual allow.

CREATE TABLE "admin_setup_checklist" (
	"item_key" varchar(64) PRIMARY KEY NOT NULL,
	"done_at" timestamp with time zone DEFAULT now() NOT NULL,
	"done_by" uuid
);
--> statement-breakpoint
ALTER TABLE "admin_setup_checklist" ADD CONSTRAINT "admin_setup_checklist_done_by_users_id_fk" FOREIGN KEY ("done_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;