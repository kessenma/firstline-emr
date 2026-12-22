CREATE TABLE "patient_specialties" (
	"patient_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "patient_specialties_patient_id_specialty_id_pk" PRIMARY KEY("patient_id","specialty_id")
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
	"user_id" uuid NOT NULL,
	"specialty_id" uuid NOT NULL,
	"position" smallint DEFAULT 0 NOT NULL,
	CONSTRAINT "user_specialties_user_id_specialty_id_pk" PRIMARY KEY("user_id","specialty_id")
);
--> statement-breakpoint
ALTER TABLE "patient_specialties" ADD CONSTRAINT "patient_specialties_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_specialties" ADD CONSTRAINT "patient_specialties_specialty_id_specialties_id_fk" FOREIGN KEY ("specialty_id") REFERENCES "public"."specialties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "specialties" ADD CONSTRAINT "specialties_field_id_specialty_fields_id_fk" FOREIGN KEY ("field_id") REFERENCES "public"."specialty_fields"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_specialties" ADD CONSTRAINT "user_specialties_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_specialties" ADD CONSTRAINT "user_specialties_specialty_id_specialties_id_fk" FOREIGN KEY ("specialty_id") REFERENCES "public"."specialties"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_specialties_specialty_idx" ON "patient_specialties" USING btree ("specialty_id");--> statement-breakpoint
CREATE UNIQUE INDEX "specialties_name_idx" ON "specialties" USING btree (lower(btrim("name")));--> statement-breakpoint
CREATE INDEX "specialties_field_idx" ON "specialties" USING btree ("field_id");--> statement-breakpoint
CREATE INDEX "user_specialties_specialty_idx" ON "user_specialties" USING btree ("specialty_id");
--> statement-breakpoint
-- gate: allow-auto-apply — the DELETE and UPDATE statements the gate matches below are all inside
-- the bodies of the mirror's functions (they run later, when a specialty is given or taken away),
-- not statements of this migration. What this migration itself runs is: CREATE TABLE and index
-- for four new tables (above), CREATE OR REPLACE FUNCTION and TRIGGER, two INSERTs of built-in
-- rows into the new tables, and one call of specialties_rebuild_holdings(), which writes only
-- user_specialties and patient_specialties. No existing row of any table is changed or removed,
-- and nothing is dropped or given another name or type. lib/specialties/migration.test.ts holds
-- the file to that.
-- The specialty mirror (db/schema/specialties.ts; plan: docs/features/specialties-and-demo-entry).
--
-- Keeps user_specialties and patient_specialties equal to the two array columns that phones,
-- released apps and the chart access rule read (users.doctor_specialty, patients.specialties),
-- in both directions, and writes the built-in fields and specialties. Same SQL as the end of
-- migration 0087; a fresh install applies this file right after the baseline
-- (POST_BASELINE_FILES in scripts/check-migrations.ts). Idempotent.
--
-- To change the mirror later: change this file AND put the changed statements in a new
-- migration (an applied migration is never edited), then point the "word for word" test in
-- lib/specialties/migration.test.ts at that migration.
--
-- Rules:
--   1. An array is written: that person's or patient's rows become the specialties whose name
--      matches an element (outer spaces and case ignored). An element that matches nothing
--      stays in the array and gets no row. The array itself is not touched.
--   2. Rows are written: the array becomes the held names in order, then the unmatched
--      elements it had, in their order.
--   3. A specialty's name changes: every array that holds the old name gets the new one.
--   Nothing is written when nothing would change.
--
-- The guard against the two directions answering each other is the setting
-- firstline.specialty_mirror, set to 'busy' for the current transaction only
-- (set_config(..., true)): it ends with the transaction and never stays on a pooled connection.
-- A caller that deletes rows wholesale (the demo reset) sets it first and calls
-- specialties_rebuild_holdings() at the end.
--
-- `select * from specialties_in_step()` returns the people and patients where the two
-- disagree. It must return nothing.

-- The specialties an array of names holds, in the array's order (first mention counts).
CREATE OR REPLACE FUNCTION "specialty_matches"(names text[])
RETURNS TABLE (specialty_id uuid, pos smallint)
LANGUAGE sql STABLE AS $$
  SELECT m.id, (row_number() OVER (ORDER BY m.first_ord) - 1)::smallint
    FROM (
      SELECT s.id, min(n.ord) AS first_ord
        FROM unnest(names) WITH ORDINALITY AS n(name, ord)
        JOIN specialties s ON lower(btrim(s.name)) = lower(btrim(n.name))
       GROUP BY s.id
    ) m
$$;
--> statement-breakpoint

-- The elements of an array that match no specialty, in their order. Never dropped.
CREATE OR REPLACE FUNCTION "specialty_unmatched"(names text[])
RETURNS text[]
LANGUAGE sql STABLE AS $$
  SELECT coalesce(array_agg(n.name ORDER BY n.ord), '{}'::text[])
    FROM unnest(names) WITH ORDINALITY AS n(name, ord)
   WHERE NOT EXISTS (
     SELECT 1 FROM specialties s WHERE lower(btrim(s.name)) = lower(btrim(n.name))
   )
$$;
--> statement-breakpoint

-- Rule 1 for one person: only the rows that differ are written.
CREATE OR REPLACE FUNCTION "specialties_set_user_rows"(uid uuid, names text[])
RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM user_specialties us
   WHERE us.user_id = uid
     AND NOT EXISTS (
       SELECT 1 FROM specialty_matches(names) m WHERE m.specialty_id = us.specialty_id
     );
  INSERT INTO user_specialties (user_id, specialty_id, "position")
  SELECT uid, m.specialty_id, m.pos FROM specialty_matches(names) m
  ON CONFLICT (user_id, specialty_id) DO UPDATE SET "position" = EXCLUDED."position"
    WHERE user_specialties."position" IS DISTINCT FROM EXCLUDED."position";
END;
$$;
--> statement-breakpoint

-- Rule 1 for one patient.
CREATE OR REPLACE FUNCTION "specialties_set_patient_rows"(pid uuid, names text[])
RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM patient_specialties ps
   WHERE ps.patient_id = pid
     AND NOT EXISTS (
       SELECT 1 FROM specialty_matches(names) m WHERE m.specialty_id = ps.specialty_id
     );
  INSERT INTO patient_specialties (patient_id, specialty_id, "position")
  SELECT pid, m.specialty_id, m.pos FROM specialty_matches(names) m
  ON CONFLICT (patient_id, specialty_id) DO UPDATE SET "position" = EXCLUDED."position"
    WHERE patient_specialties."position" IS DISTINCT FROM EXCLUDED."position";
END;
$$;
--> statement-breakpoint

-- Rule 2 for one person: the array is written only when it would differ.
CREATE OR REPLACE FUNCTION "specialties_write_user_array"(uid uuid)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  cur text[];
  nxt text[];
BEGIN
  -- Locked first, so that two writers of the same person take turns and the second one reads
  -- what the first one left.
  SELECT u.doctor_specialty INTO cur FROM users u WHERE u.id = uid FOR UPDATE;
  -- The person is gone (their rows go with them): nothing to write.
  IF NOT FOUND THEN RETURN; END IF;
  SELECT coalesce(array_agg(s.name ORDER BY us."position", s.sort, s.name), '{}'::text[])
    INTO nxt
    FROM user_specialties us JOIN specialties s ON s.id = us.specialty_id
   WHERE us.user_id = uid;
  nxt := nxt || specialty_unmatched(cur);
  IF coalesce(cur, '{}'::text[]) IS DISTINCT FROM nxt THEN
    UPDATE users SET doctor_specialty = nxt WHERE id = uid;
  END IF;
END;
$$;
--> statement-breakpoint

-- Rule 2 for one patient.
CREATE OR REPLACE FUNCTION "specialties_write_patient_array"(pid uuid)
RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
  cur text[];
  nxt text[];
BEGIN
  SELECT p.specialties INTO cur FROM patients p WHERE p.id = pid FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT coalesce(array_agg(s.name ORDER BY ps."position", s.sort, s.name), '{}'::text[])
    INTO nxt
    FROM patient_specialties ps JOIN specialties s ON s.id = ps.specialty_id
   WHERE ps.patient_id = pid;
  nxt := nxt || specialty_unmatched(cur);
  IF coalesce(cur, '{}'::text[]) IS DISTINCT FROM nxt THEN
    UPDATE patients SET specialties = nxt WHERE id = pid;
  END IF;
END;
$$;
--> statement-breakpoint

-- Trigger: users.doctor_specialty was written.
CREATE OR REPLACE FUNCTION "specialties_mirror_users"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('firstline.specialty_mirror', true) = 'busy' THEN RETURN NULL; END IF;
  PERFORM set_config('firstline.specialty_mirror', 'busy', true);
  PERFORM specialties_set_user_rows(NEW.id, NEW.doctor_specialty);
  PERFORM set_config('firstline.specialty_mirror', '', true);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Trigger: patients.specialties was written.
CREATE OR REPLACE FUNCTION "specialties_mirror_patients"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('firstline.specialty_mirror', true) = 'busy' THEN RETURN NULL; END IF;
  PERFORM set_config('firstline.specialty_mirror', 'busy', true);
  PERFORM specialties_set_patient_rows(NEW.id, NEW.specialties);
  PERFORM set_config('firstline.specialty_mirror', '', true);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Trigger: a person's rows were written.
CREATE OR REPLACE FUNCTION "specialties_mirror_user_rows"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('firstline.specialty_mirror', true) = 'busy' THEN RETURN NULL; END IF;
  PERFORM set_config('firstline.specialty_mirror', 'busy', true);
  IF TG_OP <> 'INSERT' THEN
    PERFORM specialties_write_user_array(OLD.user_id);
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.user_id IS DISTINCT FROM OLD.user_id) THEN
    PERFORM specialties_write_user_array(NEW.user_id);
  END IF;
  PERFORM set_config('firstline.specialty_mirror', '', true);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Trigger: a patient's rows were written.
CREATE OR REPLACE FUNCTION "specialties_mirror_patient_rows"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('firstline.specialty_mirror', true) = 'busy' THEN RETURN NULL; END IF;
  PERFORM set_config('firstline.specialty_mirror', 'busy', true);
  IF TG_OP <> 'INSERT' THEN
    PERFORM specialties_write_patient_array(OLD.patient_id);
  END IF;
  IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.patient_id IS DISTINCT FROM OLD.patient_id) THEN
    PERFORM specialties_write_patient_array(NEW.patient_id);
  END IF;
  PERFORM set_config('firstline.specialty_mirror', '', true);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Trigger: a specialty was added, or its name changed (rule 3).
CREATE OR REPLACE FUNCTION "specialties_mirror_names"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('firstline.specialty_mirror', true) = 'busy' THEN RETURN NULL; END IF;
  PERFORM set_config('firstline.specialty_mirror', 'busy', true);
  IF TG_OP = 'UPDATE' THEN
    -- Every array that names the old one, in any spelling, gets the new name in its place.
    UPDATE users u
       SET doctor_specialty = (
         SELECT array_agg(
                  CASE WHEN lower(btrim(n.name)) = lower(btrim(OLD.name)) THEN NEW.name ELSE n.name END
                  ORDER BY n.ord)
           FROM unnest(u.doctor_specialty) WITH ORDINALITY AS n(name, ord))
     WHERE EXISTS (
       SELECT 1 FROM unnest(u.doctor_specialty) AS n(name)
        WHERE lower(btrim(n.name)) = lower(btrim(OLD.name)) AND n.name IS DISTINCT FROM NEW.name);
    UPDATE patients p
       SET specialties = (
         SELECT array_agg(
                  CASE WHEN lower(btrim(n.name)) = lower(btrim(OLD.name)) THEN NEW.name ELSE n.name END
                  ORDER BY n.ord)
           FROM unnest(p.specialties) WITH ORDINALITY AS n(name, ord))
     WHERE EXISTS (
       SELECT 1 FROM unnest(p.specialties) AS n(name)
        WHERE lower(btrim(n.name)) = lower(btrim(OLD.name)) AND n.name IS DISTINCT FROM NEW.name);
  END IF;
  -- An array may already name the new one without holding it (the name matched nothing
  -- until now): give those their rows.
  PERFORM specialties_set_user_rows(u.id, u.doctor_specialty)
     FROM users u
    WHERE EXISTS (
            SELECT 1 FROM unnest(u.doctor_specialty) AS n(name)
             WHERE lower(btrim(n.name)) = lower(btrim(NEW.name)))
      AND NOT EXISTS (
            SELECT 1 FROM user_specialties us
             WHERE us.user_id = u.id AND us.specialty_id = NEW.id);
  PERFORM specialties_set_patient_rows(p.id, p.specialties)
     FROM patients p
    WHERE EXISTS (
            SELECT 1 FROM unnest(p.specialties) AS n(name)
             WHERE lower(btrim(n.name)) = lower(btrim(NEW.name)))
      AND NOT EXISTS (
            SELECT 1 FROM patient_specialties ps
             WHERE ps.patient_id = p.id AND ps.specialty_id = NEW.id);
  PERFORM set_config('firstline.specialty_mirror', '', true);
  RETURN NULL;
END;
$$;
--> statement-breakpoint

-- Make every person's and patient's rows equal to their array again. Only the people and
-- patients that specialties_in_step() names are looked at, only rows that differ are written,
-- and never an array. Returns how many rows it wrote. The backfill of migration 0087, the last
-- step of a restore and of a demo reset.
CREATE OR REPLACE FUNCTION "specialties_rebuild_holdings"() RETURNS integer
LANGUAGE plpgsql AS $$
DECLARE
  prev text := current_setting('firstline.specialty_mirror', true);
  off_users uuid[];
  off_patients uuid[];
  written integer := 0;
  n integer;
BEGIN
  SELECT coalesce(array_agg(o.id) FILTER (WHERE o.kind = 'user'), '{}'::uuid[]),
         coalesce(array_agg(o.id) FILTER (WHERE o.kind = 'patient'), '{}'::uuid[])
    INTO off_users, off_patients
    FROM specialties_in_step() o;
  IF cardinality(off_users) = 0 AND cardinality(off_patients) = 0 THEN
    RETURN 0;
  END IF;

  PERFORM set_config('firstline.specialty_mirror', 'busy', true);

  DELETE FROM user_specialties us
   USING users u
   WHERE u.id = us.user_id
     AND u.id = ANY (off_users)
     AND NOT EXISTS (
       SELECT 1 FROM specialty_matches(u.doctor_specialty) m WHERE m.specialty_id = us.specialty_id
     );
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  INSERT INTO user_specialties (user_id, specialty_id, "position")
  SELECT u.id, m.specialty_id, m.pos
    FROM users u CROSS JOIN LATERAL specialty_matches(u.doctor_specialty) m
   WHERE u.id = ANY (off_users)
  ON CONFLICT (user_id, specialty_id) DO UPDATE SET "position" = EXCLUDED."position"
    WHERE user_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;

  DELETE FROM patient_specialties ps
   USING patients p
   WHERE p.id = ps.patient_id
     AND p.id = ANY (off_patients)
     AND NOT EXISTS (
       SELECT 1 FROM specialty_matches(p.specialties) m WHERE m.specialty_id = ps.specialty_id
     );
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;
  INSERT INTO patient_specialties (patient_id, specialty_id, "position")
  SELECT p.id, m.specialty_id, m.pos
    FROM patients p CROSS JOIN LATERAL specialty_matches(p.specialties) m
   WHERE p.id = ANY (off_patients)
  ON CONFLICT (patient_id, specialty_id) DO UPDATE SET "position" = EXCLUDED."position"
    WHERE patient_specialties."position" IS DISTINCT FROM EXCLUDED."position";
  GET DIAGNOSTICS n = ROW_COUNT;
  written := written + n;

  PERFORM set_config('firstline.specialty_mirror', coalesce(prev, ''), true);
  RETURN written;
END;
$$;
--> statement-breakpoint

-- The people and patients whose array and rows disagree (which specialties, or their order).
CREATE OR REPLACE FUNCTION "specialties_in_step"()
RETURNS TABLE (kind text, id uuid)
LANGUAGE sql STABLE AS $$
  SELECT 'user'::text, u.id
    FROM users u
   WHERE ARRAY(SELECT m.specialty_id FROM specialty_matches(u.doctor_specialty) m ORDER BY m.pos)
         IS DISTINCT FROM
         ARRAY(SELECT us.specialty_id
                 FROM user_specialties us JOIN specialties s ON s.id = us.specialty_id
                WHERE us.user_id = u.id
                ORDER BY us."position", s.sort, s.name)
  UNION ALL
  SELECT 'patient'::text, p.id
    FROM patients p
   WHERE ARRAY(SELECT m.specialty_id FROM specialty_matches(p.specialties) m ORDER BY m.pos)
         IS DISTINCT FROM
         ARRAY(SELECT ps.specialty_id
                 FROM patient_specialties ps JOIN specialties s ON s.id = ps.specialty_id
                WHERE ps.patient_id = p.id
                ORDER BY ps."position", s.sort, s.name)
$$;
--> statement-breakpoint

-- Built-in fields and specialties: the same keys and ids on every server (an id is worked out
-- from its key). Orthopedics holds the eight names in use today, unchanged. Anesthesia and
-- Mental health arrive not in use and Beta, each with one specialty of its own name.
INSERT INTO "specialty_fields" ("id", "key", "name", "beta", "in_use", "sort") VALUES
  (md5('firstline:specialty_field:orthopedics')::uuid, 'orthopedics', 'Orthopedics', false, true, 10),
  (md5('firstline:specialty_field:anesthesia')::uuid, 'anesthesia', 'Anesthesia', true, false, 20),
  (md5('firstline:specialty_field:mental_health')::uuid, 'mental_health', 'Mental health', true, false, 30)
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

CREATE OR REPLACE TRIGGER "specialties_mirror_users_insert"
  AFTER INSERT ON "users"
  FOR EACH ROW WHEN (cardinality(NEW."doctor_specialty") > 0)
  EXECUTE FUNCTION "specialties_mirror_users"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_users_update"
  AFTER UPDATE ON "users"
  FOR EACH ROW WHEN (OLD."doctor_specialty" IS DISTINCT FROM NEW."doctor_specialty")
  EXECUTE FUNCTION "specialties_mirror_users"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_patients_insert"
  AFTER INSERT ON "patients"
  FOR EACH ROW WHEN (cardinality(NEW."specialties") > 0)
  EXECUTE FUNCTION "specialties_mirror_patients"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_patients_update"
  AFTER UPDATE ON "patients"
  FOR EACH ROW WHEN (OLD."specialties" IS DISTINCT FROM NEW."specialties")
  EXECUTE FUNCTION "specialties_mirror_patients"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_user_rows_change"
  AFTER INSERT OR DELETE ON "user_specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_mirror_user_rows"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_user_rows_update"
  AFTER UPDATE ON "user_specialties"
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION "specialties_mirror_user_rows"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_patient_rows_change"
  AFTER INSERT OR DELETE ON "patient_specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_mirror_patient_rows"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_patient_rows_update"
  AFTER UPDATE ON "patient_specialties"
  FOR EACH ROW WHEN (OLD.* IS DISTINCT FROM NEW.*)
  EXECUTE FUNCTION "specialties_mirror_patient_rows"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_names_insert"
  AFTER INSERT ON "specialties"
  FOR EACH ROW EXECUTE FUNCTION "specialties_mirror_names"();
--> statement-breakpoint
CREATE OR REPLACE TRIGGER "specialties_mirror_names_update"
  AFTER UPDATE ON "specialties"
  FOR EACH ROW WHEN (OLD."name" IS DISTINCT FROM NEW."name")
  EXECUTE FUNCTION "specialties_mirror_names"();
--> statement-breakpoint

-- The backfill: rows for every person and patient, from their arrays. It writes only
-- user_specialties and patient_specialties; no row of users or patients is touched. On a
-- fresh install there is nobody yet and it writes nothing.
SELECT "specialties_rebuild_holdings"();
