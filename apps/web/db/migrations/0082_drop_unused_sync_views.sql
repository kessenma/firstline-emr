-- Migration: drop the unused views from user-functions.sql
--
-- apps/powersync-server/custom-functions/user-functions.sql used to create six views on
-- servers that run PowerSync: user_accessible_patients (p.*) and user_accessible_notes
-- (n.*), powersync_views.patients / .notes on top of them, and powersync_views.admin_users /
-- .admin_users_details. Nothing reads them: the sync rules select from tables (a view
-- writes nothing to the WAL, so PowerSync never replicated them; see 0060), and no code in
-- apps/web, scripts or the phone names them. Because two of them select every column of
-- patients and notes, any later migration that drops or retypes a column of those tables
-- would pass CI and fresh installs (no views there) and then fail on PowerSync servers
-- ("other objects depend on it"), stopping the deploy.
--
-- Safe for the deploy gate: dropping a view loses no data. IF EXISTS: fresh installs and
-- servers without PowerSync never had them. The powersync_views schema stays (setup-database.sh
-- uses it as its "already set up" marker and grants on it).

DROP VIEW IF EXISTS powersync_views.patients;
--> statement-breakpoint
DROP VIEW IF EXISTS powersync_views.notes;
--> statement-breakpoint
DROP VIEW IF EXISTS powersync_views.admin_users_details;
--> statement-breakpoint
DROP VIEW IF EXISTS powersync_views.admin_users;
--> statement-breakpoint
DROP VIEW IF EXISTS public.user_accessible_patients;
--> statement-breakpoint
DROP VIEW IF EXISTS public.user_accessible_notes;
