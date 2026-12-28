CREATE TABLE "test_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"label" varchar(24) NOT NULL,
	"expires_at" timestamp with time zone,
	"created_by" uuid,
	"created_by_key" uuid,
	"created_by_name" text,
	"created_by_key_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "test_accounts" ADD CONSTRAINT "test_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_accounts" ADD CONSTRAINT "test_accounts_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "test_accounts" ADD CONSTRAINT "test_accounts_created_by_key_cli_keys_id_fk" FOREIGN KEY ("created_by_key") REFERENCES "public"."cli_keys"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "test_accounts_label_idx" ON "test_accounts" USING btree ("label");--> statement-breakpoint
CREATE INDEX "test_accounts_expires_at_idx" ON "test_accounts" USING btree ("expires_at");