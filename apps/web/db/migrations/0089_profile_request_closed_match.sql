-- gate: allow-auto-apply — adds a nullable column, then fills it only for requests already closed
-- by an admin's direct change, from that change's own profile log entry (the value it set against
-- the value asked for; specialties compare as a set). Requests without such an entry stay null.
-- Small table, no row is removed and no other column changes.
ALTER TABLE "user_profile_update_requests" ADD COLUMN "closed_match" boolean;--> statement-breakpoint
UPDATE "user_profile_update_requests" AS r
SET "closed_match" = (c."set_value" @> r."requested_value"::jsonb AND r."requested_value"::jsonb @> c."set_value")
FROM (
  SELECT DISTINCT ON (e."entry" ->> 'requestId')
    e."entry" ->> 'requestId' AS "request_id",
    e."entry" -> 'newValue' AS "set_value"
  FROM "user_profile_logs" AS l
  CROSS JOIN LATERAL jsonb_array_elements(
    CASE WHEN json_typeof(l."changes") = 'array' THEN l."changes"::jsonb ELSE '[]'::jsonb END
  ) AS e("entry")
  WHERE jsonb_typeof(e."entry") = 'object'
    AND e."entry" ->> 'decision' = 'superseded'
    AND e."entry" ? 'newValue'
    AND e."entry" ? 'requestId'
  ORDER BY e."entry" ->> 'requestId', l."created_at" DESC
) AS c
WHERE r."status" = 'closed'
  AND r."closed_match" IS NULL
  AND c."request_id" = r."id"::text;
