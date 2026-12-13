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

-- VIEW: user_accessible_patients
-- Helper view to resolve lead surgeon + triage user IDs for filtering
CREATE OR REPLACE VIEW user_accessible_patients AS
SELECT
  p.*,
  (SELECT elem->>'userId'
   FROM jsonb_array_elements(COALESCE(p.care_team, '[]')::jsonb) AS elem
   WHERE elem->>'isLead' = 'true' AND elem->>'role' = 'surgeon'
   LIMIT 1
  ) AS doctor_id,
  triage.id AS triaged_by_id
FROM patients p
LEFT JOIN users triage ON p.triaged_by->>'email' = triage.email;

-- VIEW: user_accessible_notes
-- Helper view to join notes with patients and resolve IDs
CREATE OR REPLACE VIEW user_accessible_notes AS
SELECT
  n.*,
  (SELECT elem->>'userId'
   FROM jsonb_array_elements(COALESCE(p.care_team, '[]')::jsonb) AS elem
   WHERE elem->>'isLead' = 'true' AND elem->>'role' = 'surgeon'
   LIMIT 1
  ) AS doctor_id,
  triage.id AS triaged_by_id,
  p.coordinator_id
FROM notes n
JOIN patients p ON n.patient_id = p.id
LEFT JOIN users triage ON p.triaged_by->>'email' = triage.email;

-- SCHEMA: powersync_views
-- Create schema and views to map table names for the client
CREATE SCHEMA IF NOT EXISTS powersync_views;

-- VIEW: powersync_views.patients
-- Maps user_accessible_patients to 'patients' table for client
CREATE OR REPLACE VIEW powersync_views.patients AS
SELECT * FROM user_accessible_patients;

-- VIEW: powersync_views.notes
-- Maps user_accessible_notes to 'notes' table for client
CREATE OR REPLACE VIEW powersync_views.notes AS
SELECT * FROM user_accessible_notes;

-- No care-team views here any more. powersync_views.care_team_patients,
-- user_care_team_conflicts, care_team_rx_orders and care_team_med_orders
-- (dropped by migration 0053_sync_rules_from_tables) were read by sync rules,
-- but a view writes nothing to the WAL, so PowerSync never replicated them and
-- those rules synced no rows. Sync rules must select from tables: see the
-- header of apps/powersync-server/config/sync-rules.yaml.

-- VIEW: powersync_views.admin_users
-- Helper view to get admin user IDs without JOIN in parameters
CREATE OR REPLACE VIEW powersync_views.admin_users AS
SELECT user_id as admin_id
FROM admins;

-- VIEW: powersync_views.admin_users_details
-- Helper view to get admin user details with JOIN (for data queries)
CREATE OR REPLACE VIEW powersync_views.admin_users_details AS
SELECT
  a.id,
  a.user_id,
  a.created_at,
  u.first_name,
  u.last_name,
  u.email
FROM admins a
INNER JOIN users u ON a.user_id = u.id;
