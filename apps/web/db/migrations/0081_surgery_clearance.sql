CREATE TABLE "patient_clearances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"kind" varchar(32) NOT NULL,
	"cleared" boolean NOT NULL,
	"marked_by_id" uuid,
	"marked_by_name" text,
	"marked_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "surgery_clearance" varchar(16) DEFAULT 'triage' NOT NULL;--> statement-breakpoint
ALTER TABLE "patient_clearances" ADD CONSTRAINT "patient_clearances_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_clearances" ADD CONSTRAINT "patient_clearances_marked_by_id_users_id_fk" FOREIGN KEY ("marked_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "patient_clearances_patient_idx" ON "patient_clearances" USING btree ("patient_id","kind","marked_at");