-- gate: allow-auto-apply — rewrites only oidc_access_tokens ids (short-lived admin sign-in tokens) to their SHA-256 hex hash, the form the app now stores and looks up; rows already in that form are left alone.
-- Admin sign-in (OIDC) access tokens are stored as SHA-256 hashes from this release on.
-- Existing rows (each valid for at most an hour) are hashed in place, so a token issued just
-- before the update keeps working. Ids that are already 64 lower-case hex characters are hashes
-- (issued tokens are UUIDs), so running this again changes nothing.
UPDATE "oidc_access_tokens"
SET "id" = encode(sha256(convert_to("id", 'UTF8')), 'hex')
WHERE "id" !~ '^[0-9a-f]{64}$';
