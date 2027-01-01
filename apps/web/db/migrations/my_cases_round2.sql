-- My cases round 2: mission membership (db/migrations/my_cases_round2.sql).
--
-- docs/features/my-cases/contract.md (Round 2, Mission membership). Applied by the
-- my_cases_round2 migration and, on a fresh install, after the baseline and after my_cases.sql
-- (scripts/check-migrations.ts POST_BASELINE_FILES). Idempotent.
--
--   1. team_members is where membership lives; users.missions stays as a copy of each person's
--      current rows (ordered by joined_at), written only by the trigger below, so code, phones
--      and backups that still read the array see the same thing.
--   2. Demo servers: a membership row takes its member's space.
--   3. team_members_backfill() fills team_members from users.missions for every account that
--      has no rows yet (ids that name no mission are left out, a mission named twice counts
--      once). It leaves users.missions exactly as it was. The migration calls it once; a
--      restore of a backup made before round 2 calls it again (lib/backup).

-- The person's current missions as the array users.missions holds.
CREATE OR REPLACE FUNCTION team_members_mission_ids(p_user uuid) RETURNS text[]
LANGUAGE sql STABLE AS $$
  SELECT COALESCE(array_agg(t.mission_id::text ORDER BY t.joined_at, t.created_at, t.id), '{}'::text[])
  FROM team_members t
  WHERE t.user_id = p_user AND t.kind = 'mission' AND t.left_at IS NULL AND t.mission_id IS NOT NULL
$$;
--> statement-breakpoint

CREATE OR REPLACE FUNCTION team_members_users_missions() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_users uuid[];
  v_user uuid;
BEGIN
  -- The backfill copies the array into rows; writing it back would only reorder it.
  IF current_setting('firstline.team_members_backfill', true) = 'on' THEN
    RETURN NULL;
  END IF;
  IF TG_OP = 'DELETE' THEN
    v_users := ARRAY[OLD.user_id];
  ELSIF TG_OP = 'UPDATE' AND OLD.user_id IS DISTINCT FROM NEW.user_id THEN
    v_users := ARRAY[OLD.user_id, NEW.user_id];
  ELSE
    v_users := ARRAY[NEW.user_id];
  END IF;
  FOREACH v_user IN ARRAY v_users LOOP
    UPDATE users u SET missions = team_members_mission_ids(v_user)
    WHERE u.id = v_user AND u.missions IS DISTINCT FROM team_members_mission_ids(v_user);
  END LOOP;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER team_members_users_missions
  AFTER INSERT OR UPDATE OR DELETE ON team_members
  FOR EACH ROW EXECUTE FUNCTION team_members_users_missions();
--> statement-breakpoint

-- Demo servers: a membership row is in its member's space.
CREATE OR REPLACE FUNCTION demo_space_from_member() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  SELECT u.demo_space INTO NEW.demo_space FROM users u WHERE u.id = NEW.user_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER space_from_member
  BEFORE INSERT OR UPDATE OF user_id, demo_space ON team_members
  FOR EACH ROW EXECUTE FUNCTION demo_space_from_member();
--> statement-breakpoint

-- Rows from users.missions for every account without any row yet. Answers how many it made.
CREATE OR REPLACE FUNCTION team_members_backfill() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  v_count integer;
BEGIN
  PERFORM set_config('firstline.team_members_backfill', 'on', true);
  WITH listed AS (
    SELECT DISTINCT ON (u.id, m.id) u.id AS user_id, m.id AS mission_id, x.ord
    FROM users u
    CROSS JOIN LATERAL unnest(u.missions) WITH ORDINALITY AS x(mission_text, ord)
    JOIN missions m ON m.id::text = x.mission_text
    WHERE u.missions IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM team_members t WHERE t.user_id = u.id)
    ORDER BY u.id, m.id, x.ord
  ), made AS (
    INSERT INTO team_members (kind, mission_id, user_id, joined_at, how)
    SELECT 'mission', l.mission_id, l.user_id, now() + make_interval(secs => l.ord / 1000000.0), 'backfill'
    FROM listed l
    RETURNING 1
  )
  SELECT count(*) INTO v_count FROM made;
  PERFORM set_config('firstline.team_members_backfill', 'off', true);
  RETURN v_count;
END;
$$;
--> statement-breakpoint

SELECT team_members_backfill();
