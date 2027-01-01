CREATE TABLE "demo_patient_pool" (
	"case_key" varchar(16) PRIMARY KEY NOT NULL,
	"kind" varchar(16) NOT NULL,
	"text" jsonb NOT NULL,
	"facts" jsonb NOT NULL,
	"labels" jsonb NOT NULL,
	"data_version" integer NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "demo_patient_pool_kind" CHECK ("demo_patient_pool"."kind" in ('telehealth', 'surgical'))
);
--> statement-breakpoint
CREATE TABLE "demo_pool_draws" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"space" uuid NOT NULL,
	"case_key" varchar(16) NOT NULL,
	"choice" varchar(8) NOT NULL,
	"language" varchar(8) NOT NULL,
	"patient_id" uuid,
	"drawn_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "demo_patient_pool_kind_idx" ON "demo_patient_pool" USING btree ("kind");--> statement-breakpoint
CREATE UNIQUE INDEX "demo_pool_draws_space_case_idx" ON "demo_pool_draws" USING btree ("space","case_key");--> statement-breakpoint
CREATE INDEX "demo_pool_draws_space_drawn_idx" ON "demo_pool_draws" USING btree ("space","drawn_at");