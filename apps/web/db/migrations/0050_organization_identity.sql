CREATE TYPE "public"."legal_document_kind" AS ENUM('staff_terms', 'staff_privacy', 'patient_agreement', 'patient_privacy');--> statement-breakpoint
CREATE TABLE "legal_document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"document_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"markdown" text NOT NULL,
	"source_markdown" text NOT NULL,
	"source_checkboxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"content" jsonb NOT NULL,
	"checkboxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"requires_reacceptance" boolean DEFAULT false NOT NULL,
	"translation_checked" boolean DEFAULT true NOT NULL,
	"base_version_id" uuid,
	"effective_at" timestamp with time zone NOT NULL,
	"published_by" uuid,
	"published_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "legal_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "legal_document_kind" NOT NULL,
	"language" varchar(20) NOT NULL,
	"draft_markdown" text DEFAULT '' NOT NULL,
	"draft_checkboxes" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"template_id" varchar(60),
	"translation_checked_by" uuid,
	"translation_checked_at" timestamp with time zone,
	"current_version_id" uuid,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "organization_profile" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"name" varchar(200),
	"short_name" varchar(40),
	"legal_name" varchar(200),
	"address" text,
	"contact_email" varchar(320),
	"contact_phone" varchar(50),
	"website" varchar(500),
	"logo_original_key" text,
	"logo_keys" jsonb,
	"logo_hash" varchar(16),
	"primary_color" varchar(7),
	"secondary_color" varchar(7),
	"brand_patient_pages" boolean DEFAULT false NOT NULL,
	"show_powered_by" boolean DEFAULT true NOT NULL,
	"updated_by" uuid,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organization_profile_single_row" CHECK ("organization_profile"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "patient_consents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"patient_id" uuid NOT NULL,
	"version_id" uuid,
	"template_id" varchar(60),
	"language" varchar(20) NOT NULL,
	"checked" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"intake_token_id" uuid,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_agreements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"version_id" uuid,
	"kind" "legal_document_kind" NOT NULL,
	"template_id" varchar(60),
	"platform" varchar(20) NOT NULL,
	"accepted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "legal_document_versions" ADD CONSTRAINT "legal_document_versions_document_id_legal_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."legal_documents"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_document_versions" ADD CONSTRAINT "legal_document_versions_published_by_users_id_fk" FOREIGN KEY ("published_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_translation_checked_by_users_id_fk" FOREIGN KEY ("translation_checked_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_documents" ADD CONSTRAINT "legal_documents_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_version_id_legal_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."legal_document_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "patient_consents" ADD CONSTRAINT "patient_consents_intake_token_id_telegram_intake_tokens_id_fk" FOREIGN KEY ("intake_token_id") REFERENCES "public"."telegram_intake_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_agreements" ADD CONSTRAINT "user_agreements_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_agreements" ADD CONSTRAINT "user_agreements_version_id_legal_document_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "public"."legal_document_versions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "legal_document_versions_document_version_idx" ON "legal_document_versions" USING btree ("document_id","version");--> statement-breakpoint
CREATE UNIQUE INDEX "legal_documents_kind_language_idx" ON "legal_documents" USING btree ("kind","language");--> statement-breakpoint
CREATE INDEX "patient_consents_patient_idx" ON "patient_consents" USING btree ("patient_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_agreements_user_version_idx" ON "user_agreements" USING btree ("user_id","version_id");--> statement-breakpoint
CREATE INDEX "user_agreements_user_idx" ON "user_agreements" USING btree ("user_id");