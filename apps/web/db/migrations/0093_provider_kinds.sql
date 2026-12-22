-- gate: allow-auto-apply — one new table with its built-in rows, and new empty columns on
-- users, rx_orders and med_orders. Additive: no row of an existing table is written, and no
-- column gets a default (Postgres adds a column without one by changing the table's
-- description only; the three checks on users and the link to provider_kinds are tested
-- against the rows that exist, which they do not change).
--
-- Kinds of care provider (docs/features/clinician-roles; docs/features/specialties-and-demo-entry,
-- D29 and phase K1): the catalogue provider_kinds, what an account states about itself
-- (users.provider_kind_id, provider_kind_other, training_stage), a place on each order for the
-- prescriber's kind as it read that day, and two more fields a profile change request can
-- name. A kind is a label: no function or trigger of the chart rule reads any of it, and no
-- sync rule names it. Everyone reads "not stated" until someone states a kind.
ALTER TYPE "public"."admin_approval_field" ADD VALUE 'providerKind';--> statement-breakpoint
ALTER TYPE "public"."admin_approval_field" ADD VALUE 'trainingStage';--> statement-breakpoint
CREATE TABLE "provider_kinds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"key" varchar(64) NOT NULL,
	"name" varchar(120) NOT NULL,
	"field_id" uuid,
	"audience" varchar(16) DEFAULT 'both' NOT NULL,
	"who_group" varchar(32),
	"sort" integer DEFAULT 0 NOT NULL,
	"retired_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "provider_kinds_key_unique" UNIQUE("key"),
	CONSTRAINT "provider_kinds_audience_known" CHECK ("provider_kinds"."audience" IN ('clinician', 'triage', 'both'))
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "provider_kind_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "provider_kind_other" varchar(60);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "training_stage" varchar(16);--> statement-breakpoint
ALTER TABLE "rx_orders" ADD COLUMN "prescriber_kind" text;--> statement-breakpoint
ALTER TABLE "med_orders" ADD COLUMN "prescriber_kind" text;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_provider_kind_id_provider_kinds_id_fk" FOREIGN KEY ("provider_kind_id") REFERENCES "public"."provider_kinds"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_training_stage_known" CHECK ("users"."training_stage" IS NULL OR "users"."training_stage" IN ('qualified', 'in_training', 'student'));--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_training_stage_needs_kind" CHECK ("users"."training_stage" IS NULL OR "users"."provider_kind_id" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_provider_kind_other_needs_kind" CHECK ("users"."provider_kind_other" IS NULL OR "users"."provider_kind_id" IS NOT NULL);
--> statement-breakpoint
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
