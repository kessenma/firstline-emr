-- The patient portal's database objects that the baseline can't carry (docs/features/
-- patient-portal/contract.md → Tables). Same SQL as the end of migration 0094; a fresh install
-- applies this file right after the baseline (POST_BASELINE_FILES in scripts/check-migrations.ts).
-- Idempotent.
--
-- 1. The chart change record is append-only (db/schema/chartChanges.ts). An UPDATE is refused
--    unless it changes nothing recorded: the same values written again (a restore of rows
--    already here), or the foreign key clearing actor_user_id when the account is deleted
--    (actor_name keeps the name). Removing rows stays possible: the patient cascade and the
--    demo reset.
CREATE OR REPLACE FUNCTION "chart_changes_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF (to_jsonb(NEW) - 'actor_user_id') = (to_jsonb(OLD) - 'actor_user_id')
     AND (NEW.actor_user_id IS NULL OR NEW.actor_user_id = OLD.actor_user_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'chart_changes is append-only (%)', TG_OP;
END;
$$;
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "chart_changes_append_only"
  BEFORE UPDATE ON "chart_changes"
  FOR EACH ROW EXECUTE FUNCTION "chart_changes_append_only"();
--> statement-breakpoint
-- 2. The organization's one settings row: every patient without a mission talks over Telegram,
--    as today (D19), sessions 30 minutes idle and 12 hours at most, the plain notice. A row
--    that is already there is left as it is.
INSERT INTO "portal_settings" ("id", "default_mode", "idle_minutes", "max_hours", "notice_choice")
VALUES ('org', 'telegram', 30, 12, 'plain')
ON CONFLICT DO NOTHING;
