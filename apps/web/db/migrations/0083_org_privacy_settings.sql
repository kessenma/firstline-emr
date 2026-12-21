-- gate: allow-auto-apply — new settings columns with defaults, plus a one-row copy of the staff bot's detail level into the new push setting so push text stays as it was
ALTER TABLE "organization_profile" ADD COLUMN "push_detail_level" varchar(20) DEFAULT 'minimal' NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "block_screenshots" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "leads_delete_patients" boolean DEFAULT false NOT NULL;--> statement-breakpoint
-- Phone push followed the staff bot's "How much a notice says" until now: keep that level.
INSERT INTO "organization_profile" ("id", "push_detail_level")
SELECT 1, "detail_level" FROM "staff_bot_settings"
WHERE "id" = 1 AND "detail_level" IN ('standard', 'full')
ON CONFLICT ("id") DO UPDATE SET "push_detail_level" = EXCLUDED."push_detail_level";
