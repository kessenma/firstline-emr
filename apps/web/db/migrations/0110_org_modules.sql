CREATE TABLE "org_modules" (
	"key" varchar(64) PRIMARY KEY NOT NULL,
	"id" uuid NOT NULL,
	"enabled" boolean NOT NULL,
	"changed_by_id" uuid,
	"changed_by_name" text,
	"changed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "org_modules_id_unique" UNIQUE("id"),
	CONSTRAINT "org_modules_id_from_key" CHECK ("org_modules"."id" = md5('firstline:org_module:' || "org_modules"."key")::uuid)
);
--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "module_preset" varchar(16);--> statement-breakpoint
ALTER TABLE "org_modules" ADD CONSTRAINT "org_modules_changed_by_id_users_id_fk" FOREIGN KEY ("changed_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "organization_profile" ADD CONSTRAINT "organization_profile_module_preset_check" CHECK ("organization_profile"."module_preset" is null or "organization_profile"."module_preset" in ('surgical', 'telehealth', 'both'));