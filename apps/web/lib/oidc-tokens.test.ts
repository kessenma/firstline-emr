import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { hashAccessToken } from "./oidc-tokens";

describe("OIDC access token hashing", () => {
  test("is lower-case hex SHA-256, the same value the migration computes in SQL", () => {
    // encode(sha256(convert_to('11111111-2222-4333-8444-555555555555','UTF8')),'hex') in Postgres
    expect(hashAccessToken("11111111-2222-4333-8444-555555555555")).toBe(
      "cf4c4732fd3b8f8a55b60871950a2f22c893ea7afd75d2146826534e3f67cc49",
    );
    expect(hashAccessToken("a")).toMatch(/^[0-9a-f]{64}$/);
    expect(hashAccessToken("a")).not.toBe(hashAccessToken("b"));
  });

  test("hashed ids match the migration's already-hashed pattern; issued tokens don't", () => {
    const alreadyHashed = /^[0-9a-f]{64}$/;
    expect(alreadyHashed.test(hashAccessToken(crypto.randomUUID()))).toBe(true);
    expect(alreadyHashed.test(crypto.randomUUID())).toBe(false);
    const sql = readFileSync(
      join(import.meta.dir, "..", "db", "migrations", "0053_hash_oidc_access_tokens.sql"),
      "utf8",
    );
    expect(sql).toContain(`WHERE "id" !~ '^[0-9a-f]{64}$'`);
  });

  test("the token endpoint stores and looks up tokens only by hash", () => {
    const route = readFileSync(join(import.meta.dir, "..", "app", "api", "oidc", "[...oidc]", "route.ts"), "utf8");
    expect(route).toContain("id: hashAccessToken(accessToken)");
    expect(route).toContain("eq(oidcAccessTokens.id, hashAccessToken(accessToken))");
    expect(route).not.toMatch(/id:\s*accessToken\b/);
  });
});
