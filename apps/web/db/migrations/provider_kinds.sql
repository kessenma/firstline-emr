-- Kinds of care provider: the built-in rows (docs/features/clinician-roles, "The list to start
-- with"; the work order docs/features/specialties-and-demo-entry, D29 and phase K1).
--
-- A kind is what a person says they are, accepted by an admin of the organization. It is a
-- label and never a right: no function of the chart rule, the sync scope or any other check
-- reads this table or the columns on `users` that point at it.
--
-- The same keys and ids on every server: an id is worked out from its key, and a kind that
-- belongs to a specialty field names it by that field's id, worked out the same way
-- (specialties.sql). A row that is already there is left as it is.
--
-- These six and no more. A further kind is a clinical name: it joins this file only with the
-- name of the clinician who confirmed it, in the commit that adds it.
--
-- Applied by the migration that made the table and, on a fresh install, right after the
-- baseline (scripts/check-migrations.ts); lib/providerKinds/builtin.ts lists the same rows
-- for code and tests, and a test holds the two together.
INSERT INTO "provider_kinds" ("id", "key", "name", "field_id", "audience", "who_group", "sort")
SELECT md5('firstline:provider_kind:' || v.key)::uuid, v.key, v.name,
       CASE WHEN v.field IS NULL THEN NULL ELSE md5('firstline:specialty_field:' || v.field)::uuid END,
       'both', v.who_group, v.sort
  FROM (VALUES
    ('doctor', 'Doctor', NULL, '2211, 2212', 10),
    ('clinical_officer', 'Clinical officer or physician assistant', NULL, '2240', 20),
    ('nurse', 'Nurse', NULL, '2221', 30),
    ('midwife', 'Midwife', NULL, '2222', 40),
    ('pharmacist', 'Pharmacist', NULL, '2262', 50),
    ('nurse_anesthetist', 'Nurse anesthetist', 'anesthesia', '2221', 60)
  ) AS v(key, name, field, who_group, sort)
ON CONFLICT DO NOTHING;
