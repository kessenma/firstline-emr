-- Prescription line rows sync to phones, read-only (Kyle, Q71: the phone schema matches the
-- web's). Same guard as 0020/0057/0061. The publication name matches POWERSYNC_PUBLICATION
-- (default: powersync_publication).
DO $$ BEGIN
  ALTER PUBLICATION powersync_publication ADD TABLE rx_order_items;
EXCEPTION WHEN undefined_object THEN
  -- Publication doesn't exist (local dev without PowerSync)
  RAISE NOTICE 'Publication powersync_publication not found, skipping';
WHEN duplicate_object THEN
  -- Table already in the publication
  NULL;
WHEN SQLSTATE '55000' THEN
  -- Publication is FOR ALL TABLES: the table is already included
  NULL;
END $$;
