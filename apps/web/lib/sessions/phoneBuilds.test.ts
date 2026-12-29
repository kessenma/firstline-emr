// The server side of the minimum build without a database (lib/sessions/phoneBuilds.ts, PRG10):
// settings, the store link, and when the sync token route refuses.
import { afterEach, describe, expect, test } from "bun:test";
import { phoneMinimums, updateRequiredFor, updateUrlFor } from "./phoneBuilds";

const NAMES = ["PHONE_MIN_BUILD_IOS", "PHONE_MIN_BUILD_ANDROID", "APP_STORE_URL", "PLAY_STORE_URL"] as const;
const saved = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));

afterEach(() => {
  for (const n of NAMES) {
    if (saved[n] === undefined) delete process.env[n];
    else process.env[n] = saved[n];
  }
});

const ios = (build: number) => ({ platform: "ios" as const, version: "1.0.x", build });

describe("phone minimums", () => {
  test("unset or empty: no minimum, nobody refused", () => {
    delete process.env.PHONE_MIN_BUILD_IOS;
    process.env.PHONE_MIN_BUILD_ANDROID = "";
    expect(phoneMinimums()).toEqual({ ios: null, android: null });
    expect(updateRequiredFor(ios(1))).toBeNull();
  });

  test("read on every call, per platform; a value that is no whole number counts as none", () => {
    process.env.PHONE_MIN_BUILD_IOS = "150";
    process.env.PHONE_MIN_BUILD_ANDROID = "1.0.3";
    expect(phoneMinimums()).toEqual({ ios: 150, android: null });
    process.env.PHONE_MIN_BUILD_IOS = "151";
    expect(phoneMinimums().ios).toBe(151);
  });

  test("the refusal names the platform, the minimum and the store link", () => {
    process.env.PHONE_MIN_BUILD_IOS = "150";
    expect(updateRequiredFor(ios(149))).toEqual({
      success: false,
      error: "Update Firstline to keep syncing.",
      code: "UPDATE_REQUIRED",
      platform: "ios",
      minimumBuild: 150,
      updateUrl: "https://firstline.care/download/",
    });
    expect(updateRequiredFor(ios(150))).toBeNull();
    expect(updateRequiredFor(null)).toBeNull();
  });

  test("store links: the server's own when https, else the Firstline download page", () => {
    process.env.APP_STORE_URL = " https://apps.example.org/firstline ";
    process.env.PLAY_STORE_URL = "http://play.example.org/firstline";
    expect(updateUrlFor("ios")).toBe("https://apps.example.org/firstline");
    expect(updateUrlFor("android")).toBe("https://firstline.care/download/");
    delete process.env.APP_STORE_URL;
    expect(updateUrlFor("ios")).toBe("https://firstline.care/download/");
  });
});
