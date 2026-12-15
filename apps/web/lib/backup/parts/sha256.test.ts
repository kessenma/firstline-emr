import { describe, expect, test } from "bun:test";
import crypto from "crypto";
import { Sha256 } from "./sha256";

function nodeHex(data: Uint8Array): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

describe("Sha256 (incremental, for the browser)", () => {
  test("matches node for empty input and short strings", () => {
    for (const s of ["", "a", "abc", "x".repeat(55), "x".repeat(56), "x".repeat(64), "x".repeat(119)]) {
      const bytes = new TextEncoder().encode(s);
      expect(new Sha256().update(bytes).hex()).toBe(nodeHex(bytes));
    }
  });

  test("gives the same digest however the input is split", () => {
    const data = crypto.randomBytes(300_001);
    const want = nodeHex(data);
    for (const step of [1, 3, 63, 64, 65, 4096, 100_000]) {
      const h = new Sha256();
      for (let i = 0; i < data.length; i += step) h.update(data.subarray(i, i + step));
      expect(h.hex()).toBe(want);
    }
  });
});
