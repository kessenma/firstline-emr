-- The stored account words, for SQL. The only live SQL file that spells them (TypeScript's one
-- place is packages/shared/src/user/accountTypes.ts; plan:
-- docs/features/specialties-and-demo-entry, "The one risk" and D23).
--
-- Callers hand over the stored word as text (users.account_type::text), so a word the enum does
-- not have yet is compared like any other and never refused as an enum value.
--   * account_is_clinician: true for 'Doctor', and for 'Clinician', the word the same accounts
--     are stored under after the rename.
--   * account_gets_every_chart: true for an admin, and for 'Triage'.
-- A word neither function knows gets nothing: not a clinician's charts and not every chart.
--
-- STABLE, not IMMUTABLE: the answer for a word changes when a release changes the words (the
-- rename, and later the end of 'Doctor'). So nothing stored may be built on it: no index, no
-- generated column, no constraint (lib/specialties/chartRule.db.test.ts looks). A function this
-- simple is planned as if its body stood in the caller, so the chart rule pays nothing for it.
--
-- Applied by the migration that put the chart rule on the specialty tables and, on a fresh
-- install, right after the baseline and before chart_sync_scope.sql
-- (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.

CREATE OR REPLACE FUNCTION account_is_clinician(p_account_type text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(p_account_type IN ('Doctor', 'Clinician'), false)
$$;

CREATE OR REPLACE FUNCTION account_gets_every_chart(p_account_type text, p_is_admin boolean)
RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(p_is_admin, false) OR coalesce(p_account_type = 'Triage', false)
$$;
