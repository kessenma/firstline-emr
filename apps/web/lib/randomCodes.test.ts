// lib/randomCodes.ts: the formats of the codes and tokens the server makes.

import { describe, expect, test } from "bun:test";
import { randomDigits, randomFromAlphabet, randomHex, randomHexCode, randomToken } from "./randomCodes";

const many = <T>(n: number, make: () => T): T[] => Array.from({ length: n }, make);

describe("randomDigits", () => {
  test("the asked number of digits, leading zeros kept", () => {
    const codes = many(4000, () => randomDigits(6));
    for (const c of codes) expect(c).toMatch(/^[0-9]{6}$/);
    // About one code in ten starts with 0; none in 4000 would mean they are being dropped.
    expect(codes.some((c) => c.startsWith("0"))).toBe(true);
    expect(randomDigits(8)).toMatch(/^[0-9]{8}$/);
    expect(randomDigits(1)).toMatch(/^[0-9]$/);
  });

  test("without a leading zero: the first digit is 1 to 9", () => {
    const codes = many(4000, () => randomDigits(6, { leadingZero: false }));
    for (const c of codes) expect(c).toMatch(/^[1-9][0-9]{5}$/);
  });

  test("every digit turns up in every place", () => {
    const codes = many(4000, () => randomDigits(4));
    for (let place = 0; place < 4; place++) {
      expect(new Set(codes.map((c) => c[place])).size).toBe(10);
    }
  });

  test("a length it cannot make evenly is refused", () => {
    for (const n of [0, -1, 1.5, 15]) expect(() => randomDigits(n)).toThrow(RangeError);
  });
});

describe("hex and tokens", () => {
  test("randomHex: two lower-case characters per byte", () => {
    expect(randomHex(16)).toMatch(/^[0-9a-f]{32}$/);
    expect(randomHex(32)).toMatch(/^[0-9a-f]{64}$/);
  });

  test("randomHexCode: upper case, 6 characters for 3 bytes", () => {
    for (const c of many(200, () => randomHexCode(3))) expect(c).toMatch(/^[0-9A-F]{6}$/);
  });

  test("randomToken: base64url without padding, 43 characters for 32 bytes", () => {
    expect(randomToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomToken(24)).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(randomToken(16)).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  test("no two alike", () => {
    expect(new Set(many(500, () => randomToken())).size).toBe(500);
    expect(new Set(many(500, () => randomHex(16))).size).toBe(500);
  });
});

describe("randomFromAlphabet", () => {
  test("the asked length, only letters of the alphabet, each of them used", () => {
    const alphabet = [..."بتجدرسعفكلمنه٢٣٤٥٦٧٨٩"];
    const codes = many(2000, () => randomFromAlphabet(6, alphabet));
    const seen = new Set<string>();
    for (const c of codes) {
      const letters = [...c];
      expect(letters).toHaveLength(6);
      for (const l of letters) {
        expect(alphabet).toContain(l);
        seen.add(l);
      }
    }
    expect(seen.size).toBe(alphabet.length);
  });

  test("an alphabet of one letter is refused", () => {
    expect(() => randomFromAlphabet(6, ["A"])).toThrow(RangeError);
  });
});

describe("the makers keep their formats", () => {
  test("prescription access code: 6 digits; its salt: 32 hex characters", async () => {
    const { generateAccessCode, generateCodeSalt } = await import("./rx-access-policy");
    for (const c of many(200, generateAccessCode)) expect(c).toMatch(/^[0-9]{6}$/);
    expect(generateCodeSalt()).toMatch(/^[0-9a-f]{32}$/);
  });

  test("call invitation: 64 hex characters", async () => {
    const { generateInviteToken } = await import("./server/videoCall");
    expect(generateInviteToken()).toMatch(/^[0-9a-f]{64}$/);
  });

  test("command-line access token: the prefix and 43 base64url characters", async () => {
    const { newAccessToken } = await import("./cli/keys/code");
    expect(newAccessToken()).toMatch(/^flc_[A-Za-z0-9_-]{43}$/);
  });
});
