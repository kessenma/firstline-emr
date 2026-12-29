// Which build each phone runs, and the minimum build (phoneBuild.ts; PRG10).
import { describe, expect, test } from "bun:test";
import {
  DEFAULT_UPDATE_URL,
  UPDATE_REQUIRED_CODE,
  countPhoneBuilds,
  mustUpdate,
  parseMinimumBuild,
  parsePhoneAppHeader,
  phoneAppHeaderValue,
  phoneBuildLabel,
  phoneBuildStatus,
  readUpdateRequired,
  type PhoneMinimums,
} from "./index";

const NONE: PhoneMinimums = { ios: null, android: null };

describe("the header a phone sends", () => {
  test("is written and read back the same", () => {
    const value = phoneAppHeaderValue("ios", "1.0.142", "143");
    expect(value).toBe("ios/1.0.142 (143)");
    expect(parsePhoneAppHeader(value)).toEqual({ platform: "ios", version: "1.0.142", build: 143 });
    expect(parsePhoneAppHeader(phoneAppHeaderValue("android", "1.0", 7))).toEqual({
      platform: "android",
      version: "1.0",
      build: 7,
    });
  });

  test("the platform is read in any case, and only iOS and Android count", () => {
    expect(phoneAppHeaderValue("IOS", "1.0.142", "143")).toBe("ios/1.0.142 (143)");
    expect(phoneAppHeaderValue("web", "1.0.142", "143")).toBeNull();
    expect(phoneAppHeaderValue("windows", "1.0", "1")).toBeNull();
    expect(parsePhoneAppHeader("macos/1.0.142 (143)")).toBeNull();
  });

  test("a value that is not exactly the shape counts as no header", () => {
    for (const v of [
      null,
      undefined,
      "",
      "ios",
      "ios/1.0.142",
      "ios/1.0.142 143",
      "ios/1.0.142 (abc)",
      "ios/1.0.142 (-1)",
      "ios/1.0.142 (1.5)",
      "ios/1.0.142 (1234567890)",
      "ios/ (143)",
      "ios/1.0 142 (143)",
      "ios/<script> (143)",
      `ios/${"1".repeat(41)} (143)`,
      `ios/1.0.142 (143)${" ".repeat(100)}x`,
    ]) {
      expect(parsePhoneAppHeader(v)).toBeNull();
    }
  });

  test("no header value is made from parts the server would refuse", () => {
    expect(phoneAppHeaderValue("ios", "", "143")).toBeNull();
    expect(phoneAppHeaderValue("ios", "1.0.142", "")).toBeNull();
    expect(phoneAppHeaderValue("ios", "1.0.142", null)).toBeNull();
    expect(phoneAppHeaderValue("ios", "1.0 beta", "143")).toBeNull();
  });
});

describe("the minimum build setting", () => {
  test("empty or absent is no minimum", () => {
    expect(parseMinimumBuild(undefined)).toBeNull();
    expect(parseMinimumBuild(null)).toBeNull();
    expect(parseMinimumBuild("")).toBeNull();
    expect(parseMinimumBuild("  ")).toBeNull();
  });

  test("a whole number of 1 or more is the minimum; anything else is none", () => {
    expect(parseMinimumBuild("143")).toBe(143);
    expect(parseMinimumBuild(" 143 ")).toBe(143);
    for (const v of ["0", "-1", "1.0.142", "143a", "1e3", "1234567890"]) {
      expect(parseMinimumBuild(v)).toBeNull();
    }
  });
});

describe("comparing a phone with the minimum", () => {
  const ios = (build: number) => ({ platform: "ios" as const, version: "1.0.x", build });
  const android = (build: number) => ({ platform: "android" as const, version: "1.0", build });

  test("no minimum: every phone is fine", () => {
    expect(phoneBuildStatus(ios(1), NONE)).toBe("ok");
    expect(mustUpdate(ios(1), NONE)).toBe(false);
  });

  test("below the minimum must update; at or above it is fine", () => {
    const min: PhoneMinimums = { ios: 143, android: null };
    expect(phoneBuildStatus(ios(142), min)).toBe("below_minimum");
    expect(mustUpdate(ios(142), min)).toBe(true);
    expect(phoneBuildStatus(ios(143), min)).toBe("ok");
    expect(phoneBuildStatus(ios(1000), min)).toBe("ok");
  });

  test("builds are compared as numbers, not text", () => {
    const min: PhoneMinimums = { ios: 99, android: null };
    expect(phoneBuildStatus(ios(100), min)).toBe("ok");
    expect(phoneBuildStatus(ios(98), min)).toBe("below_minimum");
  });

  test("each platform has its own minimum", () => {
    const min: PhoneMinimums = { ios: 143, android: 5 };
    expect(phoneBuildStatus(android(7), min)).toBe("ok");
    expect(phoneBuildStatus(android(4), min)).toBe("below_minimum");
    expect(phoneBuildStatus(android(4), { ios: 143, android: null })).toBe("ok");
  });

  test("a phone that stated nothing is unknown and never refused", () => {
    const min: PhoneMinimums = { ios: 10_000, android: 10_000 };
    expect(phoneBuildStatus(null, min)).toBe("unknown");
    expect(mustUpdate(null, min)).toBe(false);
  });

  test("the admin counts", () => {
    expect(
      countPhoneBuilds([{ status: "ok" }, { status: "unknown" }, { status: "below_minimum" }, { status: "unknown" }]),
    ).toEqual({ phones: 4, belowMinimum: 1, unknown: 2 });
  });
});

describe("labels", () => {
  test("version and build, or the unknown wording", () => {
    expect(phoneBuildLabel({ version: "1.0.142", build: 143 })).toBe("1.0.142 (143)");
    expect(phoneBuildLabel({ version: "7", build: 7 })).toBe("7");
    expect(phoneBuildLabel(null)).toBe("unknown (older than 1.0.142)");
  });
});

describe("the update-required answer", () => {
  const body = {
    success: false,
    error: "Update Firstline to keep syncing.",
    code: UPDATE_REQUIRED_CODE,
    platform: "ios",
    minimumBuild: 143,
    updateUrl: DEFAULT_UPDATE_URL,
  };

  test("is read from a 426 with the code", () => {
    expect(readUpdateRequired(426, body)).toEqual({ ...body, platform: "ios" });
  });

  test("anything else is not it", () => {
    expect(readUpdateRequired(401, body)).toBeNull();
    expect(readUpdateRequired(426, { ...body, code: "APP_TOO_OLD" })).toBeNull();
    expect(readUpdateRequired(426, null)).toBeNull();
    expect(readUpdateRequired(426, "UPDATE_REQUIRED")).toBeNull();
    expect(readUpdateRequired(426, { ...body, updateUrl: "http://example.test" })).toBeNull();
    expect(readUpdateRequired(426, { ...body, updateUrl: "javascript:alert(1)" })).toBeNull();
    expect(readUpdateRequired(426, { ...body, platform: "web" })).toBeNull();
    expect(readUpdateRequired(426, { ...body, minimumBuild: "143" })).toBeNull();
  });
});
