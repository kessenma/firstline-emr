import { describe, expect, test } from "bun:test";
import {
  callbackData,
  decide,
  deviceLabel,
  newMatchNumber,
  parseCallbackData,
  pickChoices,
  toSignInPlatform,
} from "./rules";

const ID = "3f1c2b9e-8a4d-4e2f-9b1a-0c6d5e4f3a21";

describe("pickChoices", () => {
  test("three distinct two-digit numbers including the match", () => {
    for (let i = 0; i < 200; i++) {
      const m = newMatchNumber();
      const c = pickChoices(m);
      expect(c).toHaveLength(3);
      expect(new Set(c).size).toBe(3);
      expect(c).toContain(m);
      for (const n of c) expect(n >= 10 && n <= 99).toBe(true);
    }
  });
  test("the match isn't always first", () => {
    const firsts = new Set<number>();
    for (let i = 0; i < 100; i++) {
      const c = pickChoices(42);
      firsts.add(c.indexOf(42));
    }
    expect(firsts.size).toBeGreaterThan(1);
  });
});

describe("callback data", () => {
  test("round trip, under 64 bytes", () => {
    expect(parseCallbackData(callbackData(ID, 47))).toEqual({ id: ID, choice: 47 });
    expect(parseCallbackData(callbackData(ID, "no"))).toEqual({ id: ID, choice: "no" });
    expect(Buffer.byteLength(callbackData(ID, "no"))).toBeLessThan(64);
  });
  test("anything else is refused", () => {
    for (const bad of ["", "c:x:47", `c:${ID}:7`, `c:${ID}:100`, `d:${ID}:47`, `c:${ID}:47:1`, `c:${ID.toUpperCase()}:47`]) {
      expect(parseCallbackData(bad)).toBeNull();
    }
  });
});

describe("decide", () => {
  const now = new Date("2026-12-07T10:00:00Z");
  const row = {
    status: "pending" as const,
    expiresAt: new Date("2026-12-07T10:02:00Z"),
    matchNumber: 47,
    choices: [12, 47, 88],
  };
  test("the right number approves", () => {
    expect(decide(row, 47, now)).toEqual({ outcome: "approved" });
  });
  test("another offered number denies", () => {
    expect(decide(row, 12, now)).toEqual({ outcome: "denied", reason: "wrong_number" });
  });
  test("a number never offered denies", () => {
    expect(decide(row, 50, now)).toEqual({ outcome: "denied", reason: "wrong_number" });
  });
  test("Not me denies", () => {
    expect(decide(row, "no", now)).toEqual({ outcome: "denied", reason: "not_me" });
  });
  test("after expiry nothing is approved", () => {
    expect(decide(row, 47, new Date("2026-12-07T10:02:00Z"))).toEqual({ outcome: "expired" });
  });
  test("a decided request stays decided", () => {
    for (const status of ["approved", "denied", "expired", "cancelled", "used"] as const) {
      expect(decide({ ...row, status }, 47, now)).toEqual({ outcome: "closed", status });
    }
  });
});

test("platform and device label", () => {
  expect(toSignInPlatform("ios")).toBe("ios");
  expect(toSignInPlatform("nonsense")).toBe("web");
  expect(deviceLabel("ios")).toBe("the iPhone app");
  expect(deviceLabel("web")).toBe("a web browser");
});
