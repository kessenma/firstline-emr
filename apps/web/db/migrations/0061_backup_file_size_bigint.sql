-- gate: allow-auto-apply — integer to bigint keeps every value, and the backups table holds one
-- row per backup, so the rewrite is instant. Backups sent in parts may be larger than 2 GiB.
ALTER TABLE "backups" ALTER COLUMN "file_size" SET DATA TYPE bigint;
