-- One active place per person on a patient's care team (docs/testing/sync-rig.md, F4).
-- gate: allow-auto-apply — writes only patient_care_team rows of people listed twice or more as active on one team: the earliest row stays, later ones are marked removed (kept as history), and the earliest takes a lead the person already held on a later row. Nobody gains access. Then adds the unique index; a server that made it with migration 0020 keeps its own.
--
-- Writers wait while this runs, so no new double can slip in before the index exists.
LOCK TABLE "patient_care_team" IN SHARE ROW EXCLUSIVE MODE;
--> statement-breakpoint
-- The earliest active row of a doubled person takes the earliest later lead row's role and
-- lead mark when it has none itself. Its id, assigned_by, assigned_at and created_at stay.
UPDATE "patient_care_team" AS kept
SET "role" = lead_row."role", "is_lead" = true, "updated_at" = now()
FROM (
  SELECT id, patient_id, user_id,
         row_number() OVER (PARTITION BY patient_id, user_id ORDER BY created_at, assigned_at, id) AS n
  FROM "patient_care_team"
  WHERE removed_at IS NULL
) AS first_row,
(
  SELECT DISTINCT ON (ranked.patient_id, ranked.user_id) ranked.patient_id, ranked.user_id, ranked."role"
  FROM (
    SELECT patient_id, user_id, "role", is_lead,
           row_number() OVER (PARTITION BY patient_id, user_id ORDER BY created_at, assigned_at, id) AS n
    FROM "patient_care_team"
    WHERE removed_at IS NULL
  ) AS ranked
  WHERE ranked.n > 1 AND ranked.is_lead
  ORDER BY ranked.patient_id, ranked.user_id, ranked.n
) AS lead_row
WHERE kept.id = first_row.id
  AND first_row.n = 1
  AND NOT kept.is_lead
  AND lead_row.patient_id = first_row.patient_id
  AND lead_row.user_id = first_row.user_id;
--> statement-breakpoint
-- Every later active row of a doubled person is marked removed. Its other columns stay.
UPDATE "patient_care_team" AS later
SET "removed_at" = now(), "updated_at" = now()
FROM (
  SELECT id,
         row_number() OVER (PARTITION BY patient_id, user_id ORDER BY created_at, assigned_at, id) AS n
  FROM "patient_care_team"
  WHERE removed_at IS NULL
) AS ranked
WHERE later.id = ranked.id AND ranked.n > 1;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "pct_patient_user_active_idx" ON "patient_care_team" USING btree ("patient_id","user_id") WHERE "patient_care_team"."removed_at" is null;
