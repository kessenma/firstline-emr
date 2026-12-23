CREATE TABLE "two_factor_reset_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"requested_by" uuid,
	"approved_by" uuid,
	"declined_by" uuid,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decided_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "organization_profile" ADD COLUMN "two_factor_reset_policy" varchar(16) DEFAULT 'any_admin' NOT NULL;--> statement-breakpoint
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_requested_by_users_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_approved_by_users_id_fk" FOREIGN KEY ("approved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "two_factor_reset_requests" ADD CONSTRAINT "two_factor_reset_requests_declined_by_users_id_fk" FOREIGN KEY ("declined_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "two_factor_reset_requests_user_id_idx" ON "two_factor_reset_requests" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "two_factor_reset_requests_status_idx" ON "two_factor_reset_requests" USING btree ("status");