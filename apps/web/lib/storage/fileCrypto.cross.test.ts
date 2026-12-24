// apps/web/lib/storage/fileCrypto.cross.test.ts
//
// The web app and the notifications server write the same stored-file format: a file
// sealed by each side opens on the other, whole and as ranges. Runs the Go side through
// apps/notifications-server/cmd/flecross, so it needs Go; without it the test says so
// and skips. Keys and contents are made when the test runs.

import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CHUNK_BYTES, openBuffer, sealBuffer, wrappingKeyId } from "./fileCrypto";
import { keyFromSetting } from "./storageKey";

const GO_DIR = join(import.meta.dir, "..", "..", "..", "notifications-server");
const hasGo = spawnSync("go", ["version"], { encoding: "utf8" }).status === 0;
if (!hasGo) console.warn("[fileCrypto.cross] Go is not installed here: the Node and Go cross test is skipped");

describe.skipIf(!hasGo)("stored files: Node and Go open each other's files", () => {
  const dir = mkdtempSync(join(tmpdir(), "flecross-"));
  const bin = join(dir, "flecross");

  test("builds the Go side", () => {
    const built = spawnSync("go", ["build", "-o", bin, "./cmd/flecross"], { cwd: GO_DIR, encoding: "utf8" });
    expect(built.stderr).toBe("");
    expect(built.status).toBe(0);
  }, 120_000);

  // Both readings of the setting: 64 hex characters, and a long value that is hashed.
  const settings = [crypto.randomBytes(32).toString("hex"), crypto.randomBytes(30).toString("base64url")];

  for (const [i, setting] of settings.entries()) {
    test(`files cross both ways (setting form ${i + 1})`, () => {
      const raw = keyFromSetting(setting) as Buffer;
      const key = { id: wrappingKeyId(raw), key: raw };
      const find = (id: Buffer) => (id.equals(key.id) ? key.key : null);
      const go = (...args: string[]) =>
        spawnSync(bin, args, { env: { ...process.env, FLECROSS_KEY: setting }, encoding: "utf8" });

      for (const size of [0, 1, CHUNK_BYTES, 3 * CHUNK_BYTES + 11]) {
        const path = `prod/images/123/2026-12-24T10-00-00-${size}.jpg`;
        const plain = crypto.randomBytes(size);
        const plainFile = join(dir, `p${i}-${size}`);
        writeFileSync(plainFile, plain);

        // Go seals, Node opens.
        const goSealed = join(dir, `g${i}-${size}`);
        expect(go("seal", path, plainFile, goSealed).status).toBe(0);
        expect(openBuffer(readFileSync(goSealed), find, path).equals(plain)).toBe(true);

        // Node seals, Go opens, whole and as a range.
        const nodeSealed = join(dir, `n${i}-${size}`);
        writeFileSync(nodeSealed, sealBuffer(plain, key, path));
        const opened = join(dir, `o${i}-${size}`);
        const whole = go("open", path, nodeSealed, opened);
        expect(whole.stderr).toBe("");
        expect(readFileSync(opened).equals(plain)).toBe(true);
        if (size > 100) {
          const start = Math.floor(size / 2) - 7;
          const end = size - 3;
          expect(go("open", path, nodeSealed, opened, String(start), String(end)).status).toBe(0);
          expect(readFileSync(opened).equals(plain.subarray(start, end + 1))).toBe(true);
        }

        // Neither side opens the other's file under another path.
        expect(go("open", `${path}.moved`, nodeSealed, opened).status).not.toBe(0);
        expect(() => openBuffer(readFileSync(goSealed), find, `${path}.moved`)).toThrow();
      }
    }, 60_000);
  }

  test("cleans up", () => {
    rmSync(dir, { recursive: true, force: true });
  });
});
