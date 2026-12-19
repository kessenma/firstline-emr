import { afterAll, describe, expect, test } from "bun:test";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { consumeAuthorizationCode, consumeAuthorizationCodeQuery } from "./oidc-codes";

describe("authorization code exchange query", () => {
  test("is one UPDATE that checks unused and unexpired and returns the row", () => {
    const db = drizzle(new Pool({ connectionString: "postgres://unused@127.0.0.1:1/unused" }));
    const { sql, params } = consumeAuthorizationCodeQuery("code-abc", db).toSQL();
    expect(sql.startsWith('update "oidc_authorization_codes" set "consumed_at" = now()')).toBe(true);
    expect(sql).toContain('"oidc_authorization_codes"."id" = $1');
    expect(sql).toContain('"oidc_authorization_codes"."consumed_at" is null');
    expect(sql).toContain('"oidc_authorization_codes"."expires_at" > now()');
    expect(sql).toContain("returning");
    expect(params).toEqual(["code-abc"]);
  });
});

// Runs against a migrated scratch database when OIDC_TEST_DATABASE_URL is set.
const url = process.env.OIDC_TEST_DATABASE_URL;

describe.skipIf(!url)("authorization codes against the database", () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);
  const prefix = `test-code-${Date.now()}-`;

  afterAll(async () => {
    await pool.query("DELETE FROM oidc_authorization_codes WHERE id LIKE $1", [`${prefix}%`]);
    await pool.end();
  });

  async function insertCode(id: string, expiresInSeconds: number) {
    await pool.query(
      `INSERT INTO oidc_authorization_codes (id, grant_id, payload, expires_at)
       VALUES ($1, 'grant-1', '{"accountId":"account-1"}', now() + make_interval(secs => $2))`,
      [id, expiresInSeconds],
    );
  }

  test("a code works once, also when two requests arrive together", async () => {
    const id = `${prefix}once`;
    await insertCode(id, 600);
    const results = await Promise.all([
      consumeAuthorizationCode(id, db),
      consumeAuthorizationCode(id, db),
      consumeAuthorizationCode(id, db),
    ]);
    const used = results.filter(Boolean);
    expect(used.length).toBe(1);
    expect(used[0]).toEqual({ grantId: "grant-1", payload: { accountId: "account-1" } });
    expect(await consumeAuthorizationCode(id, db)).toBeNull();
  });

  test("an expired or unknown code is refused and stays unused", async () => {
    const id = `${prefix}expired`;
    await insertCode(id, -1);
    expect(await consumeAuthorizationCode(id, db)).toBeNull();
    expect(await consumeAuthorizationCode(`${prefix}unknown`, db)).toBeNull();
    const { rows } = await pool.query("SELECT consumed_at FROM oidc_authorization_codes WHERE id = $1", [id]);
    expect(rows[0].consumed_at).toBeNull();
  });
});
