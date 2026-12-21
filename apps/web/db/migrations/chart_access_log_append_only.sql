-- The chart access record is append-only (db/schema/chartAccess.ts): no change, and no removal
-- except by the retention sweep or the demo reset, which set firstline.chart_access_purge = 'on'
-- for their own transaction. Same SQL as migration 0083; a fresh install applies this file right
-- after the baseline (POST_BASELINE_FILES in scripts/check-migrations.ts). Idempotent.
CREATE OR REPLACE FUNCTION "chart_access_log_append_only"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('firstline.chart_access_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'chart_access_log is append-only (%)', TG_OP;
END;
$$;

CREATE OR REPLACE TRIGGER "chart_access_log_append_only"
  BEFORE UPDATE OR DELETE ON "chart_access_log"
  FOR EACH ROW EXECUTE FUNCTION "chart_access_log_append_only"();
