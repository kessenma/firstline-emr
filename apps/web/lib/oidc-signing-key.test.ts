import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { createPublicKey, generateKeyPairSync } from "crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import jwt from "jsonwebtoken";
import { Pool } from "pg";
import { OidcConfigError } from "./oidc-config";
import {
  describeSigningKey,
  loadOrCreateStoredSigningKey,
  parseSigningKeyValue,
  resolveOidcSigningKey,
  STORED_SIGNING_KEY_ID,
} from "./oidc-signing-key";

const rsa2048 = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
const pem = rsa2048.export({ type: "pkcs8", format: "pem" }).toString();

const savedEnv = { key: process.env.OIDC_SIGNING_KEY, totp: process.env.TOTP_ENCRYPTION_KEY };
afterEach(() => {
  process.env.OIDC_SIGNING_KEY = savedEnv.key;
  process.env.TOTP_ENCRYPTION_KEY = savedEnv.totp;
  if (savedEnv.key === undefined) delete process.env.OIDC_SIGNING_KEY;
  if (savedEnv.totp === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
});

describe("OIDC_SIGNING_KEY formats", () => {
  const expectedKid = describeSigningKey(rsa2048, "env").kid;

  test("PEM, PEM with \\n escapes, base64 of PEM and JWK all give the same key", () => {
    const forms = [
      pem,
      pem.replace(/\n/g, "\\n"),
      Buffer.from(pem).toString("base64"),
      JSON.stringify(rsa2048.export({ format: "jwk" })),
    ];
    for (const form of forms) {
      expect(describeSigningKey(parseSigningKeyValue(form), "env").kid).toBe(expectedKid);
    }
  });

  test("refuses unreadable, non-RSA and short keys with a config error", () => {
    expect(() => parseSigningKeyValue("not a key")).toThrow(OidcConfigError);
    const ec = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey;
    expect(() => parseSigningKeyValue(ec.export({ type: "pkcs8", format: "pem" }).toString())).toThrow(
      /must be an RSA private key/,
    );
    const short = generateKeyPairSync("rsa", { modulusLength: 1024 }).privateKey;
    expect(() => parseSigningKeyValue(short.export({ type: "pkcs8", format: "pem" }).toString())).toThrow(
      /at least 2048 bits/,
    );
  });

  test("the published JWK verifies a token signed with the private key", () => {
    const key = describeSigningKey(rsa2048, "env");
    expect(key.jwk).toMatchObject({ kty: "RSA", kid: key.kid, use: "sig", alg: "RS256" });
    expect(key.jwk).not.toHaveProperty("d");
    const token = jwt.sign({ sub: "account-1" }, key.privateKeyPem, {
      algorithm: "RS256",
      header: { alg: "RS256", typ: "JWT", kid: key.kid },
    });
    const publicKey = createPublicKey({ key: key.jwk, format: "jwk" });
    expect((jwt.verify(token, publicKey, { algorithms: ["RS256"] }) as { sub: string }).sub).toBe("account-1");
  });

  test("with OIDC_SIGNING_KEY set the database isn't touched", async () => {
    process.env.OIDC_SIGNING_KEY = pem.replace(/\n/g, "\\n");
    const noDb = new Proxy({}, { get: () => { throw new Error("database used"); } });
    const key = await resolveOidcSigningKey(noDb as never);
    expect(key.source).toBe("env");
  });

  test("without OIDC_SIGNING_KEY and TOTP_ENCRYPTION_KEY it names both settings", async () => {
    delete process.env.OIDC_SIGNING_KEY;
    delete process.env.TOTP_ENCRYPTION_KEY;
    const noDb = new Proxy({}, { get: () => { throw new Error("database used"); } });
    await expect(resolveOidcSigningKey(noDb as never)).rejects.toThrow(/OIDC_SIGNING_KEY, or TOTP_ENCRYPTION_KEY/);
  });
});

// Runs against a migrated scratch database when OIDC_TEST_DATABASE_URL is set.
const url = process.env.OIDC_TEST_DATABASE_URL;

describe.skipIf(!url)("stored signing key against the database", () => {
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);
  const totpA = "a".repeat(64);
  const totpB = "b".repeat(64);
  let before: unknown[] = [];

  beforeAll(async () => {
    // Keep any existing row (e.g. one the dev server created) and put it back afterwards.
    before = (await pool.query("SELECT * FROM oidc_signing_keys WHERE id = $1", [STORED_SIGNING_KEY_ID])).rows;
    await pool.query("DELETE FROM oidc_signing_keys WHERE id = $1", [STORED_SIGNING_KEY_ID]);
  });

  afterAll(async () => {
    await pool.query("DELETE FROM oidc_signing_keys WHERE id = $1", [STORED_SIGNING_KEY_ID]);
    for (const row of before as Array<Record<string, unknown>>) {
      await pool.query(
        "INSERT INTO oidc_signing_keys (id, encrypted_private_key, iv, tag, created_at) VALUES ($1,$2,$3,$4,$5)",
        [row.id, row.encrypted_private_key, row.iv, row.tag, row.created_at],
      );
    }
    await pool.end();
  });

  test("generated once: parallel first calls and later calls get the same key", async () => {
    delete process.env.OIDC_SIGNING_KEY;
    process.env.TOTP_ENCRYPTION_KEY = totpA;
    const first = await Promise.all([1, 2, 3].map(() => resolveOidcSigningKey(db)));
    const kids = new Set(first.map((k) => k.kid));
    expect(kids.size).toBe(1);
    expect(first[0].source).toBe("database");
    const again = describeSigningKey(await loadOrCreateStoredSigningKey(db), "database");
    expect(again.kid).toBe(first[0].kid);
    const { rows } = await pool.query("SELECT encrypted_private_key FROM oidc_signing_keys");
    expect(rows.length).toBe(1);
    expect(rows[0].encrypted_private_key).not.toContain("PRIVATE KEY");
  });

  test("a different TOTP_ENCRYPTION_KEY can't read it and says what to do", async () => {
    delete process.env.OIDC_SIGNING_KEY;
    process.env.TOTP_ENCRYPTION_KEY = totpB;
    await expect(loadOrCreateStoredSigningKey(db)).rejects.toThrow(/could not be decrypted/);
  });
});
