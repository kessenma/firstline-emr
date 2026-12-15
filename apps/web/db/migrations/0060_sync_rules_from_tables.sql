-- Migration: sync rules read tables, not views
--
-- The PowerSync sync rules used to read care team rx orders, med orders,
-- patients and conflicts from views in the powersync_views schema. A view
-- writes nothing to the WAL, so PowerSync never replicated them and those rules
-- synced no rows: a doctor who wasn't an admin got no orders on the phone. The
-- sync rules now read rx_orders, med_orders and care_team_conflicts directly
-- (buckets medication_orders and user_care_team, sync-rules.yaml), so the four
-- views have no reader left (nothing in apps/web uses them) and are dropped.
--
-- Safe for the deploy gate: dropping a view loses no data.
-- IF EXISTS: fresh installs never had these views.

DROP VIEW IF EXISTS powersync_views.care_team_rx_orders;
--> statement-breakpoint
DROP VIEW IF EXISTS powersync_views.care_team_med_orders;
--> statement-breakpoint
DROP VIEW IF EXISTS powersync_views.care_team_patients;
--> statement-breakpoint
DROP VIEW IF EXISTS powersync_views.user_care_team_conflicts;
--> statement-breakpoint

-- Every table the sync rules now read must be in the replication publication.
-- They already are wherever the publication is FOR ALL TABLES (how the setup
-- scripts create it) and wherever admins receive them through the 'global'
-- bucket; this makes it explicit for a per-table publication. One table per
-- statement, so a table that is already in it doesn't stop the others.
-- Publication name matches POWERSYNC_PUBLICATION (default: powersync_publication),
-- as in 0020_add_patient_care_team.
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['rx_orders', 'med_orders', 'care_team_conflicts', 'patient_care_team']
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION powersync_publication ADD TABLE %I', tbl);
    EXCEPTION WHEN undefined_object THEN
      -- Publication doesn't exist yet (e.g., local dev without PowerSync)
      RAISE NOTICE 'Publication powersync_publication not found, skipping';
      EXIT;
    WHEN duplicate_object THEN
      -- Table already in publication
      NULL;
    WHEN SQLSTATE '55000' THEN
      -- Publication is FOR ALL TABLES, individual adds not needed
      EXIT;
    END;
  END LOOP;
END $$;
