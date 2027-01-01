-- Built-in specialty field Medicine and two more Mental health names (docs/features/org-modules/
-- README.md, Phase 4, D7). The same two statements as db/migrations/specialties.sql, which a
-- fresh install applies after the baseline; lib/specialties/migration.test.ts holds them word
-- for word. Rows that exist are left alone (ON CONFLICT DO NOTHING), so this only adds:
--   specialty_fields: medicine (Medicine, no Beta mark, not in use, sort 40)
--   specialties:      medicine_family, medicine_internal, medicine_pediatrics,
--                     medicine_obstetrics_gynecology, medicine_dermatology,
--                     medicine_rheumatology, medicine_endocrinology_diabetes,
--                     medicine_cardiology (Medicine); mental_health_psychiatry,
--                     mental_health_psychotherapy (Mental health)
-- Names from the UK's list of recognised medical specialties (The Postgraduate Medical
-- Education and Training Order of Council 2010, SI 2010/473, Schedule, and articles 3 and 4 for
-- general practice), Open Government Licence v3.0. A name already held as an `unsorted` name
-- (someone typed it before) becomes this built-in row; its holders keep it (specialties.sql,
-- rule 3).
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
