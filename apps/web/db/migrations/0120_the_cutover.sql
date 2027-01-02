-- gate: allow-auto-apply — the cutover: one reviewed change of shape, rehearsed on a copy, that must go in with the release that reads the new shape (plan D30). What the marker lets through is listed below.
--
-- The cutover (plan: docs/features/specialties-and-demo-entry, "The cutover: one merge", D21,
-- D22, D28). In one transaction:
--
--   1. Stop unless every person's and patient's specialty rows equal their list.
--   2. The copy from the two list columns goes: its four triggers and four functions.
--   3. The functions and triggers of the specialty tables as they are from now on
--      (db/migrations/specialties.sql, word for word), and the patients' live-update function
--      reading the rows (from db/migrations/add_patient_realtime_trigger.sql, word for word).
--   4. Stop if any function still names a column this file takes away or gives a new name.
--   5. The two list columns go: one on users, one on patients. The rows of user_specialties
--      and patient_specialties are what they held, and stay as they are.
--   6. The stored word for an account that treats patients becomes Clinician. No row is
--      written for it: the value of the type gets its new label.
--   7. Five columns, one notice type and two group chat titles get the names the plan gave
--      them; open profile requests that ask for the old word ask for the new one.
--   8. Every session ends: each account's two session counters go up by one.
--
-- Nothing here writes sync_scope, patient_access or a specialty row: who holds which chart is
-- the same before and after (scripts/access-snapshot.ts, run on a copy before and after).
--
-- What the marker lets through (the deploy check would stop each of these): the removal of
-- the copy's triggers and functions and of the two columns; the new names of five columns and
-- of two type values; four statements that write rows (two chat titles, open profile requests,
-- the session counters); and the row writes inside the function bodies of specialties.sql.
--
-- The way back is apps/web/scripts/cutover-down.sql.

DO $$
DECLARE
  off integer;
BEGIN
  SELECT count(*) INTO off FROM specialties_in_step();
  IF off > 0 THEN
    RAISE EXCEPTION 'cutover: % people or patients hold specialty rows that differ from their list. Nothing was changed. Run: select specialties_rebuild_holdings(); then look at: select * from specialties_in_step();', off;
  END IF;
END;
$$;
--> statement-breakpoint
DROP TRIGGER IF EXISTS "a_specialties_copy_user_insert" ON "users";
--> statement-breakpoint
DROP TRIGGER IF EXISTS "a_specialties_copy_user_update" ON "users";
--> statement-breakpoint
DROP TRIGGER IF EXISTS "a_specialties_copy_patient_insert" ON "patients";
--> statement-breakpoint
DROP TRIGGER IF EXISTS "a_specialties_copy_patient_update" ON "patients";
--> statement-breakpoint
DROP FUNCTION IF EXISTS "specialties_copy_user"();
--> statement-breakpoint
DROP FUNCTION IF EXISTS "specialties_copy_patient"();
--> statement-breakpoint
DROP FUNCTION IF EXISTS "specialties_rebuild_holdings"();
--> statement-breakpoint
DROP FUNCTION IF EXISTS "specialties_in_step"();
--> statement-breakpoint

-- db/migrations/specialties.sql, word for word.
-- Specialties as tables (db/schema/specialties.ts; plan:
-- docs/features/specialties-and-demo-entry, D1, D21 and D32).
--
-- The four tables are the only place specialties live since the cutover: the two list columns
-- (one on users, one on patients) are gone, and with them the copy that kept the rows equal to
-- them. This file holds the functions code writes the rows with, the triggers on the four
-- tables, and the built-in fields and specialties. A fresh install applies it right after the
-- baseline (POST_BASELINE_FILES in scripts/check-migrations.ts); the cutover's migration ends
-- with the same SQL. Idempotent.
--
-- To change it later: change this file AND put the changed statements in a new migration (an
-- applied migration is never edited), then point the "word for word" test in
-- lib/specialties/migration.test.ts at that migration.
--
-- Rules:
--   1. A list of names is given to a person or a patient (specialties_set_user_rows,
--      specialties_set_patient_rows; the server's one writer is lib/specialties/assign.ts):
--      their rows become the specialties the names name (outer white space and case ignored,
--      as the chart rule compares names). A blank gets no row; a name given twice gets one.
--      Only rows that differ are written, so the same names again write nothing.
--   2. A name that matches no specialty becomes a specialty of the field `unsorted`, retired
--      from its first day: kept by its holders, offered to nobody. Its key and id are worked
--      out from the name, so every server gives the same name the same id. (The server's
--      writer refuses a new name that is not offered; this rule is for a restore, which puts
--      back what a backup held.)
--   3. A specialty that is not `unsorted` arrives under a name an `unsorted` one has (the
--      catalogue restored after the people, a later built-in row): the `unsorted` one makes
--      way and its holders hold the arriving one.
--   4. A holdings row gets its id from its pair and its demo space from its person or patient.
--
-- No statement in this file writes users or patients, and no trigger on the four tables does.
--
-- The chart rule reads the two holdings tables and has its own triggers on them
-- (chart_sync_scope.sql): it runs when a row is added or removed, inside the statement that
-- wrote it.

-- The distinct names of a list that are not blank, in the list's order (first mention
-- counts): `norm` stands for the name as names are compared (its md5, so that a name of any
-- length can be compared and kept unique), `name` is the name as it was first written.
CREATE OR REPLACE FUNCTION "specialty_names"(names text[])
RETURNS TABLE (norm text, name text, pos integer)
LANGUAGE sql IMMUTABLE AS $$
  SELECT g.norm, g.name, (row_number() OVER (ORDER BY g.first_ord) - 1)::integer
    FROM (
      SELECT md5(lower(btrim(n.name, E' \t\r\n'))) AS norm,
             (array_agg(btrim(n.name, E' \t\r\n') ORDER BY n.ord))[1] AS name,
             min(n.ord) AS first_ord
        FROM unnest(names) WITH ORDINALITY AS n(name, ord)
       WHERE btrim(n.name, E' \t\r\n') <> ''
       GROUP BY 1
    ) g
$$;
--> statement-breakpoint

-- The id of the `unsorted` specialty for a name (rule 2), from what specialty_names() gives
-- as `norm`.
CREATE OR REPLACE FUNCTION "specialty_unsorted_id"(norm text)
RETURNS uuid
LANGUAGE sql IMMUTABLE AS $$
  SELECT md5('firstline:specialty:unsorted:' || norm)::uuid
$$;
--> statement-breakpoint

-- The specialties a list of names holds, in the list's order: the specialty of that name,
-- or the `unsorted` one the name gets.
CREATE OR REPLACE FUNCTION "specialty_ids"(names text[])
RETURNS TABLE (specialty_id uuid, pos integer)
LANGUAGE sql STABLE AS $$
  SELECT coalesce(s.id, specialty_unsorted_id(n.norm)), n.pos
    FROM specialty_names(names) n
    LEFT JOIN specialties s ON md5(lower(btrim(s.name, E' \t\r\n'))) = n.norm
$$;
--> statement-breakpoint

-- Rule 2: make the `unsorted` specialties the names of a list need and do not have yet.
-- Answers how many it made.
CREATE OR REPLACE FUNCTION "specialties_keep_unmatched"(names text[])
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  made integer := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM specialty_names(names) n
     WHERE NOT EXISTS (SELECT 1 FROM specialties s WHERE md5(lower(btrim(s.name, E' \t\r\n'))) = n.norm)
  ) THEN
    RETURN 0;
  END IF;
  -- The field is a built-in row; it is written again here only for a server whose catalogue
  -- is being restored and is not back yet.
  INSERT INTO specialty_fields ("id", "key", "name", "beta", "in_use", "sort")
  VALUES (md5('firstline:specialty_field:unsorted')::uuid, 'unsorted', 'Unsorted', false, false, 900)
  ON CONFLICT DO NOTHING;
  INSERT INTO specialties ("id", "field_id", "key", "name", "on_patients", "sort", "retired_at")
  SELECT specialty_unsorted_id(n.norm), md5('firstline:specialty_field:unsorted')::uuid,
         'unsorted:' || n.norm, n.name, true, 0, now()
    FROM specialty_names(names) n
   WHERE NOT EXISTS (SELECT 1 FROM specialties s WHERE md5(lower(btrim(s.name, E' \t\r\n'))) = n.norm)
   ORDER BY n.norm
  ON CONFLICT DO NOTHING;
  GET DIAGNOSTICS made = ROW_COUNT;
  RETURN made;
END;
$$;
--> statement-breakpoint

-- Rule 1 for one person. Answers how many rows of user_specialties it wrote.
CREATE OR REPLACE FUNCTION "specialties_set_user_rows"(uid uuid, names text[])
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  written integer := 0;
  n integer;
BEGIN
  PERFORM specialties_keep_unmatched(names);
  -- New rows first, then the ones no longer named: the chart rule looks after each of the two
  -- statements (chart_sync_scope.sql), and this way it never sees the person without a
  -- specialty they keep.
  INSERT INTO user_specialties ("user_id", "specialty_id", "position")
  SELECT uid, m.specialty_id, m.pos FROM specialty_ids(names) m
  ON CONFLICT ("user_id", "specialty_id") DO UPDATE SET "position" = EXCLUDED."position"
    WHERE user_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  DELETE FROM user_specialties us
   WHERE us.user_id = uid
     AND NOT EXISTS (SELECT 1 FROM specialty_ids(names) m WHERE m.specialty_id = us.specialty_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN written + n;
END;
$$;
--> statement-breakpoint

-- Rule 1 for one patient. Answers how many rows of patient_specialties it wrote.
CREATE OR REPLACE FUNCTION "specialties_set_patient_rows"(pid uuid, names text[])
RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  written integer := 0;
  n integer;
BEGIN
  PERFORM specialties_keep_unmatched(names);
  -- New rows first, then the ones no longer named: the chart rule looks after each of the two
  -- statements (chart_sync_scope.sql), and this way it never sees the patient without a
  -- specialty they keep.
  INSERT INTO patient_specialties ("patient_id", "specialty_id", "position")
  SELECT pid, m.specialty_id, m.pos FROM specialty_ids(names) m
  ON CONFLICT ("patient_id", "specialty_id") DO UPDATE SET "position" = EXCLUDED."position"
    WHERE patient_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  DELETE FROM patient_specialties ps
   WHERE ps.patient_id = pid
     AND NOT EXISTS (SELECT 1 FROM specialty_ids(names) m WHERE m.specialty_id = ps.specialty_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN written + n;
END;
$$;
--> statement-breakpoint

-- Trigger on users: the person's demo space was set (a visitor's account): its rows follow.
CREATE OR REPLACE FUNCTION "specialties_space_of_user"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE user_specialties us SET "demo_space" = NEW.demo_space
   WHERE us.user_id = NEW.id AND us.demo_space IS DISTINCT FROM NEW.demo_space;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Rule 4, on user_specialties.
CREATE OR REPLACE FUNCTION "specialties_fill_user_row"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.id := md5('firstline:user_specialty:' || NEW.user_id::text || ':' || NEW.specialty_id::text)::uuid;
  SELECT u.demo_space INTO NEW.demo_space FROM users u WHERE u.id = NEW.user_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Rule 4, on patient_specialties.
CREATE OR REPLACE FUNCTION "specialties_fill_patient_row"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.id := md5('firstline:patient_specialty:' || NEW.patient_id::text || ':' || NEW.specialty_id::text)::uuid;
  SELECT p.demo_space INTO NEW.demo_space FROM patients p WHERE p.id = NEW.patient_id;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Rule 3, before the row lands: an `unsorted` specialty of the same name steps aside. It takes
-- its own key as its name for a moment, so the arriving row can have the name (names are
-- unique); its holders are moved, and it is removed, once the arriving row is there.
CREATE OR REPLACE FUNCTION "specialties_name_arrives"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unsorted_field CONSTANT uuid := md5('firstline:specialty_field:unsorted')::uuid;
BEGIN
  IF NEW.field_id = unsorted_field THEN RETURN NEW; END IF;
  UPDATE specialties s SET "name" = s.key
   WHERE s.field_id = unsorted_field
     AND s.id <> NEW.id
     AND s.id = specialty_unsorted_id(md5(lower(btrim(NEW.name, E' \t\r\n'))))
     AND md5(lower(btrim(s.name, E' \t\r\n'))) = md5(lower(btrim(NEW.name, E' \t\r\n')));
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Rule 3, after the row landed: whoever held the `unsorted` specialty of this name holds the
-- arriving one, at the place in their order the other had; then the `unsorted` one goes. New
-- rows first, then the old ones: the chart rule looks after each statement and never sees a
-- holder without the specialty. An `unsorted` row ends here at once.
CREATE OR REPLACE FUNCTION "specialties_name_arrived"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unsorted_field CONSTANT uuid := md5('firstline:specialty_field:unsorted')::uuid;
  gone uuid;
BEGIN
  IF NEW.field_id = unsorted_field THEN RETURN NULL; END IF;
  gone := specialty_unsorted_id(md5(lower(btrim(NEW.name, E' \t\r\n'))));
  IF gone = NEW.id OR NOT EXISTS (
    SELECT 1 FROM specialties s WHERE s.id = gone AND s.field_id = unsorted_field
  ) THEN
    RETURN NULL;
  END IF;
  INSERT INTO user_specialties ("user_id", "specialty_id", "position")
  SELECT us.user_id, NEW.id, us."position" FROM user_specialties us WHERE us.specialty_id = gone
  ON CONFLICT ("user_id", "specialty_id") DO NOTHING;
  DELETE FROM user_specialties us WHERE us.specialty_id = gone;
  INSERT INTO patient_specialties ("patient_id", "specialty_id", "position")
  SELECT ps.patient_id, NEW.id, ps."position" FROM patient_specialties ps WHERE ps.specialty_id = gone
  ON CONFLICT ("patient_id", "specialty_id") DO NOTHING;
  DELETE FROM patient_specialties ps WHERE ps.specialty_id = gone;
  DELETE FROM specialties s WHERE s.id = gone;
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Built-in fields and specialties: the same keys and ids on every server (an id is worked out
-- from its key). Orthopedics holds the eight names in use today, unchanged. Anesthesia and
-- Mental health arrive not in use and Beta; Anesthesia has one specialty of its own name.
-- Medicine (no Beta mark) and the two more Mental health names came with the
-- organization-modules work
-- (docs/features/org-modules/README.md, D7): each name is from the UK's list of recognised
-- medical specialties (SI 2010/473; "Built-in names and their source" in that plan), and their
-- keys carry the field (`pediatrics` is Pediatric Orthopedics). They arrive not in use; the
-- Telehealth preset switches Medicine and Mental health on.
-- `unsorted` holds what rule 2 makes and is empty on a new server.
INSERT INTO "specialty_fields" ("id", "key", "name", "beta", "in_use", "sort") VALUES
  (md5('firstline:specialty_field:orthopedics')::uuid, 'orthopedics', 'Orthopedics', false, true, 10),
  (md5('firstline:specialty_field:anesthesia')::uuid, 'anesthesia', 'Anesthesia', true, false, 20),
  (md5('firstline:specialty_field:mental_health')::uuid, 'mental_health', 'Mental health', true, false, 30),
  (md5('firstline:specialty_field:medicine')::uuid, 'medicine', 'Medicine', false, false, 40),
  (md5('firstline:specialty_field:unsorted')::uuid, 'unsorted', 'Unsorted', false, false, 900)
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "specialties" ("id", "field_id", "key", "name", "on_patients", "sort")
SELECT md5('firstline:specialty:' || v.key)::uuid, f.id, v.key, v.name, true, v.sort
  FROM (VALUES
    ('orthopedics', 'hand', 'Hand & Upper Extremity', 10),
    ('orthopedics', 'foot_and_ankle', 'Foot & Ankle', 20),
    ('orthopedics', 'spine', 'Spine', 30),
    ('orthopedics', 'sports_arthroscopy', 'Sports Medicine & Arthroscopy', 40),
    ('orthopedics', 'trauma', 'Orthopedic Trauma', 50),
    ('orthopedics', 'pediatrics', 'Pediatric Orthopedics', 60),
    ('orthopedics', 'oncology', 'Orthopedic Oncology', 70),
    ('orthopedics', 'total_joints_arthroplasty', 'Total Joints & Arthroplasty', 80),
    ('anesthesia', 'anesthesia', 'Anesthesia', 10),
    ('mental_health', 'mental_health', 'Mental health', 10),
    ('mental_health', 'mental_health_psychiatry', 'Psychiatry', 20),
    ('mental_health', 'mental_health_psychotherapy', 'Psychotherapy', 30),
    ('medicine', 'medicine_family', 'Family medicine', 10),
    ('medicine', 'medicine_internal', 'Internal medicine', 20),
    ('medicine', 'medicine_pediatrics', 'Pediatrics', 30),
    ('medicine', 'medicine_obstetrics_gynecology', 'Obstetrics and gynecology', 40),
    ('medicine', 'medicine_dermatology', 'Dermatology', 50),
    ('medicine', 'medicine_rheumatology', 'Rheumatology', 60),
    ('medicine', 'medicine_endocrinology_diabetes', 'Endocrinology and diabetes', 70),
    ('medicine', 'medicine_cardiology', 'Cardiology', 80)
  ) AS v(field, key, name, sort)
  JOIN specialty_fields f ON f.key = v.field
ON CONFLICT DO NOTHING;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "a_specialties_space_of_user"
  AFTER UPDATE ON "users"
  FOR EACH ROW WHEN (OLD."demo_space" IS DISTINCT FROM NEW."demo_space")
  EXECUTE FUNCTION "specialties_space_of_user"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_fill_row"
  BEFORE INSERT OR UPDATE ON "user_specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_fill_user_row"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_fill_row"
  BEFORE INSERT OR UPDATE ON "patient_specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_fill_patient_row"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_name_arrives"
  BEFORE INSERT OR UPDATE OF "name" ON "specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_name_arrives"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_name_arrived_insert"
  AFTER INSERT ON "specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_name_arrived"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_name_arrived_update"
  AFTER UPDATE ON "specialties"
  FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name")
  EXECUTE FUNCTION "specialties_name_arrived"();
--> statement-breakpoint

-- The patients' live-update function, from db/migrations/add_patient_realtime_trigger.sql, word for word.
CREATE OR REPLACE FUNCTION notify_patient_change()
RETURNS TRIGGER AS $$
DECLARE
  payload json;
BEGIN
  -- Build the notification payload with patient info
  payload = json_build_object(
    'operation', TG_OP,
    'patient_id', COALESCE(NEW.id, OLD.id),
    'first_name', COALESCE(NEW.first_name, OLD.first_name),
    'last_name', COALESCE(NEW.last_name, OLD.last_name),
    'status', COALESCE(NEW.status, OLD.status),
    'priority', COALESCE(NEW.priority, OLD.priority),
    -- The patient's specialties, by name and in order: rows of patient_specialties since the
    -- cutover (the list column is gone). The server touches the patient's row after it
    -- writes the rows (lib/specialties/assign.ts), so a change of them is announced too.
    'specialties', (
      SELECT coalesce(json_agg(s.name ORDER BY ps.position, s.name), '[]'::json)
        FROM patient_specialties ps JOIN specialties s ON s.id = ps.specialty_id
       WHERE ps.patient_id = COALESCE(NEW.id, OLD.id)
    ),
    'coordinator_id', COALESCE(NEW.coordinator_id, OLD.coordinator_id),
    'updated_at', COALESCE(NEW.updated_at, OLD.updated_at)
  );

  -- Send notification on the patients_changes channel
  PERFORM pg_notify('patients_changes', payload::text);

  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint

DO $$
DECLARE
  named text;
BEGIN
  SELECT string_agg(p.proname, ', ' ORDER BY p.proname) INTO named
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = current_schema()
     AND p.prosrc ~ '\m(doctor_specialty|prescribing_dr|has_specialty_without_doctors)\M|\m(NEW|OLD|p|u|patients)\.specialties\M';
  IF named IS NOT NULL THEN
    RAISE EXCEPTION 'cutover: these functions still name a column the cutover takes away or gives a new name: %. Nothing was changed.', named;
  END IF;
END;
$$;
--> statement-breakpoint
ALTER TABLE "users" DROP COLUMN "doctor_specialty";
--> statement-breakpoint
ALTER TABLE "patients" DROP COLUMN "specialties";
--> statement-breakpoint
ALTER TYPE "public"."account_type" RENAME VALUE 'Doctor' TO 'Clinician';
--> statement-breakpoint
ALTER TABLE "rx_orders" RENAME COLUMN "prescribing_dr" TO "prescriber_name";
--> statement-breakpoint
ALTER TABLE "rx_orders" RENAME COLUMN "doctor_specialty" TO "prescriber_specialty";
--> statement-breakpoint
ALTER TABLE "med_orders" RENAME COLUMN "prescribing_dr" TO "prescriber_name";
--> statement-breakpoint
ALTER TABLE "med_orders" RENAME COLUMN "doctor_specialty" TO "prescriber_specialty";
--> statement-breakpoint
ALTER TABLE "patients" RENAME COLUMN "has_specialty_without_doctors" TO "has_specialty_without_clinicians";
--> statement-breakpoint
ALTER TYPE "public"."notification_type" RENAME VALUE 'specialty_no_doctors' TO 'specialty_no_clinicians';
--> statement-breakpoint
UPDATE "internal_message_threads" SET "title" = 'All Clinicians' WHERE "title" = 'All Doctors';
--> statement-breakpoint
UPDATE "internal_message_threads" SET "title" = 'All Triage and Clinicians' WHERE "title" = 'All Triage and Doctors';
--> statement-breakpoint
UPDATE "user_profile_update_requests"
   SET "requested_value" = CASE WHEN "requested_value"::text = '"Doctor"' THEN to_json('Clinician'::text) ELSE "requested_value" END,
       "current_value" = CASE WHEN "current_value"::text = '"Doctor"' THEN to_json('Clinician'::text) ELSE "current_value" END
 WHERE "field_name" = 'accountType' AND "status" = 'pending'
   AND ("requested_value"::text = '"Doctor"' OR "current_value"::text = '"Doctor"');
--> statement-breakpoint
UPDATE "users" SET "token_version" = "token_version" + 1, "web_session_version" = "web_session_version" + 1;
