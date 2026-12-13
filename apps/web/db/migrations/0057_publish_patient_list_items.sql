-- Clinical lists on the phone (OpenEMR compatibility Phase 5): add patient_list_items to the
-- PowerSync publication so the `clinical_lists` bucket can replicate it. Same guard as 0020.
-- The publication name matches POWERSYNC_PUBLICATION (default: powersync_publication).
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE patient_list_items;
EXCEPTION WHEN undefined_object THEN
  -- Publication doesn't exist (local dev without PowerSync)
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  -- Table already in the publication
  NULL;
WHEN SQLSTATE '55000' THEN
  -- Publication is FOR ALL TABLES; individual adds not needed
  NULL;
END $$;
