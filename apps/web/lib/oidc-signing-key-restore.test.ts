// Restoring the admin sign-in signing key from a backup: kept when this
// server's TOTP_ENCRYPTION_KEY decrypts it, replaced by a new key (one log
// line) when it doesn't, untouched when the backup has none.
import { afterEach, describe, expect, test } from "bun:test";
import { createPrivateKey, generateKeyPairSync } from "crypto";
import { getTableName } from "drizzle-orm";
import { decryptSecret, encryptSecret } from "./totp";
import { restoreStoredSigningKey, STORED_SIGNING_KEY_ID } from "./oidc-signing-key";

// Made-up keys with spaces, so they are never mistaken for real hex/base64 values.
const KEY_HERE = "made up totp key for this server ".repeat(2);
const KEY_ELSEWHERE = "made up totp key for another server ".repeat(2);

const savedTotp = process.env.TOTP_ENCRYPTION_KEY;
afterEach(() => {
  if (savedTotp === undefined) delete process.env.TOTP_ENCRYPTION_KEY;
  else process.env.TOTP_ENCRYPTION_KEY = savedTotp;
});

function sealedKey(totpKey: string) {
  process.env.TOTP_ENCRYPTION_KEY = totpKey;
  const pem = generateKeyPairSync("rsa", { modulusLength: 2048 })
    .privateKey.export({ type: "pkcs8", format: "pem" })
    .toString();
  const s = encryptSecret(pem);
  return { pem, row: { encryptedPrivateKey: s.encrypted, iv: s.iv, tag: s.tag } };
}

function fakeDb() {
  const writes: { table: string; values: Record<string, unknown>; set: Record<string, unknown> }[] = [];
  return {
    writes,
    db: {
      insert: (table: unknown) => ({
        values: (values: Record<string, unknown>) => ({
          onConflictDoUpdate: async (opts: { set: Record<string, unknown> }) => {
            writes.push({ table: getTableName(table as never), values, set: opts.set });
          },
        }),
      }),
    } as never,
  };
}

describe("restoreStoredSigningKey", () => {
  test("a key this server can decrypt is kept as the stored key", async () => {
    const { pem, row } = sealedKey(KEY_HERE);
    const { db, writes } = fakeDb();
    process.env.TOTP_ENCRYPTION_KEY = KEY_HERE;

    expect(await restoreStoredSigningKey(row, db)).toBe("kept");
    expect(writes).toHaveLength(1);
    expect(writes[0].table).toBe("oidc_signing_keys");
    expect(writes[0].values).toMatchObject({ id: STORED_SIGNING_KEY_ID, ...row });
    expect(writes[0].set).toMatchObject(row);
    const restored = decryptSecret(
      String(writes[0].values.encryptedPrivateKey),
      String(writes[0].values.iv),
      String(writes[0].values.tag),
    );
    expect(restored).toBe(pem);
  });

  test("a key encrypted with another server's key is replaced by a new one, with one log line", async () => {
    const { pem, row } = sealedKey(KEY_ELSEWHERE);
    const { db, writes } = fakeDb();
    process.env.TOTP_ENCRYPTION_KEY = KEY_HERE;

    const lines: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]) => lines.push(args.map(String).join(" "));
    let outcome: string;
    try {
      outcome = await restoreStoredSigningKey(row, db);
    } finally {
      console.log = original;
    }

    expect(outcome).toBe("replaced");
    expect(lines).toHaveLength(1);
    expect(writes).toHaveLength(1);
    expect(writes[0].values.encryptedPrivateKey).not.toBe(row.encryptedPrivateKey);
    // The new key decrypts here and is a usable RSA key, and it isn't the old one.
    const fresh = decryptSecret(
      String(writes[0].values.encryptedPrivateKey),
      String(writes[0].values.iv),
      String(writes[0].values.tag),
    );
    expect(fresh).not.toBe(pem);
    const key = createPrivateKey(fresh);
    expect(key.asymmetricKeyType).toBe("rsa");
    expect(key.asymmetricKeyDetails?.modulusLength).toBe(2048);
  });

  test("a damaged row is replaced too", async () => {
    const { row } = sealedKey(KEY_HERE);
    const { db, writes } = fakeDb();
    process.env.TOTP_ENCRYPTION_KEY = KEY_HERE;
    const original = console.log;
    console.log = () => {};
    try {
      expect(await restoreStoredSigningKey({ ...row, tag: "" }, db)).toBe("replaced");
    } finally {
      console.log = original;
    }
    expect(writes).toHaveLength(1);
  });

  test("a backup without a signing key leaves the current key alone", async () => {
    const { db, writes } = fakeDb();
    expect(await restoreStoredSigningKey(null, db)).toBe("none");
    expect(writes).toHaveLength(0);
  });
});
