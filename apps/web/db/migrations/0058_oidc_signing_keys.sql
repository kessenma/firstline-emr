CREATE TABLE "oidc_signing_keys" (
	"id" varchar(64) PRIMARY KEY NOT NULL,
	"encrypted_private_key" text NOT NULL,
	"iv" text NOT NULL,
	"tag" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
