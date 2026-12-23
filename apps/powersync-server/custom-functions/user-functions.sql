-- PowerSync Custom Functions for User Context
-- These functions extract user information from JWT tokens for use in sync rules

-- Create publication for PowerSync if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'powersync') THEN
        CREATE PUBLICATION powersync FOR ALL TABLES;
    END IF;
END
$$;

-- Extract user ID from JWT token
CREATE OR REPLACE FUNCTION token_user_id()
RETURNS UUID AS $$
BEGIN
  -- PowerSync automatically provides token claims in context
  -- The 'sub' (subject) claim contains the user ID
  RETURN NULLIF(current_setting('powersync.token_parameters', true)::json->>'sub', '')::UUID;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- Extract user role from JWT token
CREATE OR REPLACE FUNCTION token_user_role()
RETURNS TEXT AS $$
BEGIN
  -- Extract role from token claims
  RETURN NULLIF(current_setting('powersync.token_parameters', true)::json->>'role', '');
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- Extract organization ID from JWT token
CREATE OR REPLACE FUNCTION token_org_id()
RETURNS UUID AS $$
BEGIN
  -- Extract organization ID from token claims
  RETURN NULLIF(current_setting('powersync.token_parameters', true)::json->>'org_id', '')::UUID;
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- Check if user has specific role
CREATE OR REPLACE FUNCTION token_has_role(required_role TEXT)
RETURNS BOOLEAN AS $$
DECLARE
  user_role TEXT;
BEGIN
  user_role := token_user_role();
  RETURN user_role = required_role OR user_role = 'Admin';
EXCEPTION
  WHEN OTHERS THEN
    RETURN FALSE;
END;
$$ LANGUAGE plpgsql STABLE;

-- Get user email from token
CREATE OR REPLACE FUNCTION token_user_email()
RETURNS TEXT AS $$
BEGIN
  RETURN NULLIF(current_setting('powersync.token_parameters', true)::json->>'email', '');
EXCEPTION
  WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE;

-- Comments for documentation
COMMENT ON FUNCTION token_user_id() IS 'Extracts the user ID (sub claim) from the JWT token';
COMMENT ON FUNCTION token_user_role() IS 'Extracts the user role from the JWT token';
COMMENT ON FUNCTION token_org_id() IS 'Extracts the organization ID from the JWT token';
COMMENT ON FUNCTION token_has_role(TEXT) IS 'Checks if the user has a specific role or is an Admin';
COMMENT ON FUNCTION token_user_email() IS 'Extracts the user email from the JWT token';


-- SCHEMA: powersync_views
-- Kept as setup-database.sh's "already set up" marker; it holds no views any more.
CREATE SCHEMA IF NOT EXISTS powersync_views;

-- No views here. The sync rules read tables only: a view writes nothing to the WAL, so
-- PowerSync never replicates it and a rule reading one syncs no rows (see the header of
-- apps/powersync-server/config/sync-rules.yaml). The care-team views went with migration
-- 0060_sync_rules_from_tables; user_accessible_patients / _notes, powersync_views.patients /
-- .notes / .admin_users / .admin_users_details with 0082_drop_unused_sync_views. The first two
-- selected every column of patients and notes, so a migration that dropped or retyped one
-- of those columns failed on PowerSync servers only.
