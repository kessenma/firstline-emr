-- gate: allow-auto-apply — four new tables, functions, triggers and built-in rows. No existing
-- table is altered and no row of users or patients is written. The DELETE and UPDATE statements
-- are inside the copy's functions and act only on rows of the four new tables.
--
-- Specialties as tables (docs/features/specialties-and-demo-entry, D24 and D32): the catalogue
-- (specialty_fields, specialties) and what each person and patient holds (user_specialties,
-- patient_specialties), copied one way from users.doctor_specialty and patients.specialties by
-- the functions and triggers below (the same text as specialties.sql). Nothing reads the tables
-- yet, no sync rule names them, and the two array columns stay what everything reads and writes.
CREATE TABLE "patient_specialties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"demo_space" uuid
);
--> statement-breakpoint
CREATE TABLE "specialties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"field_id" uuid NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"on_patients" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specialties_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "specialty_fields" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"beta" boolean DEFAULT false NOT NULL,
	"in_use" boolean DEFAULT false NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "specialty_fields_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "user_specialties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"demo_space" uuid
);
--> statement-breakpoint
ALTER TABLE "patient_specialties" ADD CONSTRAINT "patient_specialties_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_specialties" ADD CONSTRAINT "patient_specialties_specialty_id_specialties_id_fk" FOREIGN KEY ("specialty_id") REFERENCES "public"."specialties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specialties" ADD CONSTRAINT "specialties_field_id_specialty_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."specialty_fields"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_specialties" ADD CONSTRAINT "user_specialties_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_specialties" ADD CONSTRAINT "user_specialties_specialty_id_specialties_id_fk" FOREIGN KEY ("specialty_id") REFERENCES "public"."specialties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "patient_specialties_pair_idx" ON "patient_specialties" USING btree ("patient_id","specialty_id");--> statement-breakpoint
CREATE INDEX "patient_specialties_specialty_idx" ON "patient_specialties" USING btree ("specialty_id");--> statement-breakpoint
CREATE INDEX "patient_specialties_demo_space_idx" ON "patient_specialties" USING btree ("demo_space") WHERE "patient_specialties"."demo_space" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "specialties_name_idx" ON "specialties" USING btree (md5(lower(btrim("name", E' \t\r\n'))));--> statement-breakpoint
CREATE INDEX "specialties_field_idx" ON "specialties" USING btree ("field_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_specialties_pair_idx" ON "user_specialties" USING btree ("user_id","specialty_id");--> statement-breakpoint
CREATE INDEX "user_specialties_specialty_idx" ON "user_specialties" USING btree ("specialty_id");
--> statement-breakpoint
-- Specialties as tables, copied one way from the two array columns
-- (db/schema/specialties.ts; plan: docs/features/specialties-and-demo-entry, D24 and D32).
--
-- users.doctor_specialty and patients.specialties stay what everything reads and writes until
-- the cutover. This file keeps user_specialties and patient_specialties equal to them, and
-- writes the built-in fields and specialties. It is the same SQL as the end of the migration
-- that created the tables; a fresh install applies this file right after the baseline
-- (POST_BASELINE_FILES in scripts/check-migrations.ts). Idempotent.
--
-- To change it later: change this file AND put the changed statements in a new migration (an
-- applied migration is never edited), then point the "word for word" test in
-- lib/specialties/migration.test.ts at that migration.
--
-- Rules:
--   1. An array is written: that person's or patient's rows become the specialties its
--      elements name (outer white space and case ignored, as the chart rule compares names).
--      A blank element gets no row; a name given twice gets one. Only rows that differ are
--      written, so a write that leaves the same names writes nothing.
--   2. A name that matches no specialty becomes a specialty of the field `unsorted`, retired
--      from its first day: kept by its holders, offered to nobody. Its key and id are worked
--      out from the name, so every server gives the same name the same id.
--   3. A specialty that is not `unsorted` arrives under a name an `unsorted` one has (the
--      catalogue restored after the people, a later built-in row): the `unsorted` one makes
--      way and its holders hold the arriving one.
--   4. A holdings row gets its id from its pair and its demo space from its person or patient.
--
-- One way only. No statement in this file writes users or patients, and no trigger on the four
-- tables does: the triggers on users and patients write the four tables, the triggers on the
-- four tables write the four tables or nothing. So the copy cannot answer itself, and nothing
-- here can change an array.
--
-- On users and patients the copy's triggers are named to sort before the chart rule's
-- (chart_access_users, chart_access_patients; triggers of one kind fire by name): the rows are
-- written first, then the chart rule runs, once.
--
-- `select * from specialties_in_step()` returns the people and patients whose rows disagree
-- with their array. It must return nothing.

-- The distinct names of an array that are not blank, in the array's order (first mention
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

-- The specialties an array of names holds, in the array's order: the specialty of that name,
-- or the `unsorted` one the name gets.
CREATE OR REPLACE FUNCTION "specialty_ids"(names text[])
RETURNS TABLE (specialty_id uuid, pos integer)
LANGUAGE sql STABLE AS $$
  SELECT coalesce(s.id, specialty_unsorted_id(n.norm)), n.pos
    FROM specialty_names(names) n
    LEFT JOIN specialties s ON md5(lower(btrim(s.name, E' \t\r\n'))) = n.norm
$$;
--> statement-breakpoint

-- Rule 2: make the `unsorted` specialties the names of an array need and do not have yet.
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
  DELETE FROM user_specialties us
   WHERE us.user_id = uid
     AND NOT EXISTS (SELECT 1 FROM specialty_ids(names) m WHERE m.specialty_id = us.specialty_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  INSERT INTO user_specialties ("user_id", "specialty_id", "position")
  SELECT uid, m.specialty_id, m.pos FROM specialty_ids(names) m
  ON CONFLICT ("user_id", "specialty_id") DO UPDATE SET "position" = EXCLUDED."position"
    WHERE user_specialties."position" IS DISTINCT FROM EXCLUDED."position";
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
  DELETE FROM patient_specialties ps
   WHERE ps.patient_id = pid
     AND NOT EXISTS (SELECT 1 FROM specialty_ids(names) m WHERE m.specialty_id = ps.specialty_id);
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  INSERT INTO patient_specialties ("patient_id", "specialty_id", "position")
  SELECT pid, m.specialty_id, m.pos FROM specialty_ids(names) m
  ON CONFLICT ("patient_id", "specialty_id") DO UPDATE SET "position" = EXCLUDED."position"
    WHERE patient_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN written + n;
END;
$$;
--> statement-breakpoint

-- Trigger on users: the array was written (rule 1).
CREATE OR REPLACE FUNCTION "specialties_copy_user"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM specialties_set_user_rows(NEW.id, NEW.doctor_specialty);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Trigger on patients: the array was written (rule 1).
CREATE OR REPLACE FUNCTION "specialties_copy_patient"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM specialties_set_patient_rows(NEW.id, NEW.specialties);
  RETURN NULL;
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

-- Rule 3, before the row lands: an `unsorted` specialty of the same name makes way.
CREATE OR REPLACE FUNCTION "specialties_name_arrives"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unsorted_field CONSTANT uuid := md5('firstline:specialty_field:unsorted')::uuid;
  gone uuid;
BEGIN
  IF NEW.field_id = unsorted_field THEN RETURN NEW; END IF;
  FOR gone IN
    SELECT s.id FROM specialties s
     WHERE s.field_id = unsorted_field
       AND s.id <> NEW.id
       AND md5(lower(btrim(s.name, E' \t\r\n'))) = md5(lower(btrim(NEW.name, E' \t\r\n')))
  LOOP
    DELETE FROM user_specialties us WHERE us.specialty_id = gone;
    DELETE FROM patient_specialties ps WHERE ps.specialty_id = gone;
    DELETE FROM specialties s WHERE s.id = gone;
  END LOOP;
  RETURN NEW;
END;
$$;
--> statement-breakpoint

-- Rule 3, after the row landed: everyone whose array names it (or named it under the name it
-- had) gets their rows again. An `unsorted` row made by the copy itself ends here at once.
CREATE OR REPLACE FUNCTION "specialties_name_arrived"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  unsorted_field CONSTANT uuid := md5('firstline:specialty_field:unsorted')::uuid;
  wanted text[];
BEGIN
  IF NEW.field_id = unsorted_field THEN RETURN NULL; END IF;
  wanted := ARRAY[md5(lower(btrim(NEW.name, E' \t\r\n')))];
  IF TG_OP = 'UPDATE' THEN
    wanted := wanted || md5(lower(btrim(OLD.name, E' \t\r\n')));
  END IF;
  PERFORM specialties_set_user_rows(u.id, u.doctor_specialty)
     FROM users u
    WHERE EXISTS (SELECT 1 FROM specialty_names(u.doctor_specialty) n WHERE n.norm = ANY (wanted));
  PERFORM specialties_set_patient_rows(p.id, p.specialties)
     FROM patients p
    WHERE EXISTS (SELECT 1 FROM specialty_names(p.specialties) n WHERE n.norm = ANY (wanted));
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- The people and patients whose rows disagree with their array: which specialties, their
-- order, or the demo space on a row.
CREATE OR REPLACE FUNCTION "specialties_in_step"()
RETURNS TABLE (kind text, id uuid)
LANGUAGE sql STABLE AS $$
  SELECT 'user'::text, u.id
    FROM users u
   WHERE ARRAY(SELECT m.specialty_id FROM specialty_ids(u.doctor_specialty) m ORDER BY m.pos)
         IS DISTINCT FROM
         ARRAY(SELECT us.specialty_id FROM user_specialties us
                WHERE us.user_id = u.id ORDER BY us."position", us.specialty_id)
      OR EXISTS (SELECT 1 FROM user_specialties us
                  WHERE us.user_id = u.id AND us.demo_space IS DISTINCT FROM u.demo_space)
  UNION ALL
  SELECT 'patient'::text, p.id
    FROM patients p
   WHERE ARRAY(SELECT m.specialty_id FROM specialty_ids(p.specialties) m ORDER BY m.pos)
         IS DISTINCT FROM
         ARRAY(SELECT ps.specialty_id FROM patient_specialties ps
                WHERE ps.patient_id = p.id ORDER BY ps."position", ps.specialty_id)
      OR EXISTS (SELECT 1 FROM patient_specialties ps
                  WHERE ps.patient_id = p.id AND ps.demo_space IS DISTINCT FROM p.demo_space)
$$;
--> statement-breakpoint

-- Make every person's and patient's rows equal to their array again. Only the people and
-- patients that specialties_in_step() names are looked at, and only rows that differ are
-- written. Answers how many rows of the two holdings tables it wrote. The backfill of the
-- migration, and the last step of a restore and of a demo reset.
CREATE OR REPLACE FUNCTION "specialties_rebuild_holdings"() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  off record;
  written integer := 0;
  n integer;
BEGIN
  FOR off IN SELECT o.kind, o.id FROM specialties_in_step() o ORDER BY o.kind, o.id LOOP
    IF off.kind = 'user' THEN
      SELECT specialties_set_user_rows(u.id, u.doctor_specialty) INTO n FROM users u WHERE u.id = off.id;
      written := written + coalesce(n, 0);
      UPDATE user_specialties us SET "demo_space" = u.demo_space
        FROM users u
       WHERE u.id = off.id AND us.user_id = u.id AND us.demo_space IS DISTINCT FROM u.demo_space;
    ELSE
      SELECT specialties_set_patient_rows(p.id, p.specialties) INTO n FROM patients p WHERE p.id = off.id;
      written := written + coalesce(n, 0);
      UPDATE patient_specialties ps SET "demo_space" = p.demo_space
        FROM patients p
       WHERE p.id = off.id AND ps.patient_id = p.id AND ps.demo_space IS DISTINCT FROM p.demo_space;
    END IF;
    GET DIAGNOSTICS n = ROW_COUNT;
    written := written + n;
  END LOOP;
  RETURN written;
END;
$$;
--> statement-breakpoint

-- Built-in fields and specialties: the same keys and ids on every server (an id is worked out
-- from its key). Orthopedics holds the eight names in use today, unchanged. Anesthesia and
-- Mental health arrive not in use and Beta, each with one specialty of its own name.
-- `unsorted` holds what rule 2 makes and is empty on a new server.
INSERT INTO "specialty_fields" ("id", "key", "name", "beta", "in_use", "sort") VALUES
  (md5('firstline:specialty_field:orthopedics')::uuid, 'orthopedics', 'Orthopedics', false, true, 10),
  (md5('firstline:specialty_field:anesthesia')::uuid, 'anesthesia', 'Anesthesia', true, false, 20),
  (md5('firstline:specialty_field:mental_health')::uuid, 'mental_health', 'Mental health', true, false, 30),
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
    ('mental_health', 'mental_health', 'Mental health', 10)
  ) AS v(field, key, name, sort)
  JOIN specialty_fields f ON f.key = v.field
ON CONFLICT DO NOTHING;
--> statement-breakpoint

CREATE OR REPLACE TRIGGER "a_specialties_copy_user_insert"
  AFTER INSERT ON "users"
  FOR EACH ROW WHEN (cardinality(NEW."doctor_specialty") > 0)
  EXECUTE FUNCTION "specialties_copy_user"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "a_specialties_copy_user_update"
  AFTER UPDATE ON "users"
  FOR EACH ROW WHEN (OLD."doctor_specialty" IS DISTINCT FROM NEW."doctor_specialty")
  EXECUTE FUNCTION "specialties_copy_user"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "a_specialties_space_of_user"
  AFTER UPDATE ON "users"
  FOR EACH ROW WHEN (OLD."demo_space" IS DISTINCT FROM NEW."demo_space")
  EXECUTE FUNCTION "specialties_space_of_user"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "a_specialties_copy_patient_insert"
  AFTER INSERT ON "patients"
  FOR EACH ROW WHEN (cardinality(NEW."specialties") > 0)
  EXECUTE FUNCTION "specialties_copy_patient"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "a_specialties_copy_patient_update"
  AFTER UPDATE ON "patients"
  FOR EACH ROW WHEN (OLD."specialties" IS DISTINCT FROM NEW."specialties")
  EXECUTE FUNCTION "specialties_copy_patient"();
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

-- The backfill: rows for every person and patient, from their arrays. It writes only the four
-- new tables; no row of users or patients is touched. On a new server there is nobody yet and
-- it writes nothing.
SELECT "specialties_rebuild_holdings"();
