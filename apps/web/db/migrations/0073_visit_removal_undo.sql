ALTER TABLE "patient_encounters" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD COLUMN "removed_by_id" uuid;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD COLUMN "removed_from_status" "encounter_status";--> statement-breakpoint
ALTER TABLE "patient_observations" ADD COLUMN "removed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD COLUMN "removed_by_id" uuid;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD COLUMN "removed_from_status" "observation_status";--> statement-breakpoint
ALTER TABLE "patient_observations" ADD COLUMN "removed_with_visit" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "patient_encounters" ADD CONSTRAINT "patient_encounters_removed_by_id_users_id_fk" FOREIGN KEY ("removed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_observations" ADD CONSTRAINT "patient_observations_removed_by_id_users_id_fk" FOREIGN KEY ("removed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;