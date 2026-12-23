-- gate: allow-auto-apply — the new type holds every old value (text cast, no row can fail) and only
-- user_profile_update_requests uses it; the two UPDATEs move requests that older servers stored as
-- denied/approved with a fixed note to the real withdrawn / closed statuses (notes kept, so older
-- app builds still label them right). Small table, no row is removed.
CREATE TYPE "public"."profile_request_status" AS ENUM('pending', 'approved', 'denied', 'withdrawn', 'closed');--> statement-breakpoint
ALTER TABLE "user_profile_update_requests" ALTER COLUMN "status" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "user_profile_update_requests" ALTER COLUMN "status" SET DATA TYPE "public"."profile_request_status" USING "status"::text::"public"."profile_request_status";--> statement-breakpoint
ALTER TABLE "user_profile_update_requests" ALTER COLUMN "status" SET DEFAULT 'pending';--> statement-breakpoint
UPDATE "user_profile_update_requests" SET "status" = 'withdrawn' WHERE "status" = 'denied' AND "review_notes" = 'Withdrawn by the person who asked.';--> statement-breakpoint
UPDATE "user_profile_update_requests" SET "status" = 'closed' WHERE "status" IN ('approved', 'denied') AND "review_notes" = 'Closed: an admin changed this directly.';
