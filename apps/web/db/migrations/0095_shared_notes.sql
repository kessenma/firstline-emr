ALTER TYPE "public"."note_edit_type" ADD VALUE 'shared';--> statement-breakpoint
ALTER TYPE "public"."note_edit_type" ADD VALUE 'unshared';--> statement-breakpoint
ALTER TABLE "portal_settings" ADD COLUMN "share_notes" boolean DEFAULT false NOT NULL;