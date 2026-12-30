import { describe, expect, test } from "bun:test";
import { CONFIG_FEATURES, CONFIG_VARS } from "./registry";
import { secretHint, serverConfigStatus } from "./status";

describe("registry", () => {
  test("names are unique and features exist", () => {
    const names = CONFIG_VARS.map((v) => v.name);
    expect(new Set(names).size).toBe(names.length);
    const ids = new Set(CONFIG_FEATURES.map((f) => f.id));
    for (const v of CONFIG_VARS) expect(ids.has(v.feature)).toBe(true);
  });

  test("only settings-style features have no required variable", () => {
    const settingsOnly = CONFIG_FEATURES.filter(
      (f) => !CONFIG_VARS.some((v) => v.feature === f.id && v.need === "required"),
    ).map((f) => f.id);
    expect(settingsOnly.sort()).toEqual(
      // push: off until an admin turns it on; every setting has a default (push gateway).
      ["admin-consoles", "app-links", "offline-sync", "push", "sign-in-policy"].sort(),
    );
    for (const id of settingsOnly) {
      expect(CONFIG_FEATURES.find((f) => f.id === id)!.level).toBe("optional");
    }
  });

  test("build-time variables are exactly the NEXT_PUBLIC_ ones", () => {
    for (const v of CONFIG_VARS) {
      expect(!!v.buildTime).toBe(v.name.startsWith("NEXT_PUBLIC_"));
    }
  });

  test("secrets are never fixed values", () => {
    for (const v of CONFIG_VARS.filter((x) => x.secret)) {
      expect(v.source === "fixed").toBe(false);
    }
  });
});

describe("serverConfigStatus", () => {
  test("states follow the required variables", () => {
    const s = serverConfigStatus({
      DATABASE_URL: "postgres://x",
      RESEND_API_KEY: "re_1234567890abcdef",
      STAFF_BOT_TOKEN: "",
      TELEGRAM_BOT_TOKEN: "123:abc",
    });
    const by = Object.fromEntries(s.map((f) => [f.id, f]));
    expect(by.core.state).toBe("partial");
    expect(by.core.missing).toContain("NEXTAUTH_SECRET");
    expect(by.email.state).toBe("ready");
    expect(by["staff-bot"].state).toBe("off");
    expect(by["patient-telegram"].state).toBe("partial");
    expect(by["patient-telegram"].missing).toEqual(["NEXT_PUBLIC_TELEGRAM_BOT_NAME"]);
  });

  test("secrets only ever show a hint", () => {
    const s = serverConfigStatus({ RESEND_API_KEY: "re_supersecretvalue99", NEXTAUTH_URL: "https://emr.example.org" });
    const all = s.flatMap((f) => f.vars);
    const key = all.find((v) => v.name === "RESEND_API_KEY")!;
    expect(key.display).toBe("re…99");
    expect(JSON.stringify(s)).not.toContain("supersecret");
    expect(all.find((v) => v.name === "NEXTAUTH_URL")!.display).toBe("https://emr.example.org");
  });

  test("settings-only features are ready once anything is set", () => {
    const by = Object.fromEntries(serverConfigStatus({ REQUIRE_2FA_LOGIN: "true" }).map((f) => [f.id, f]));
    expect(by["sign-in-policy"].state).toBe("ready");
    expect(by["offline-sync"].state).toBe("off");
  });

  test("short secrets don't reveal characters", () => {
    expect(secretHint("abc")).toBe("set");
  });

  test("the storage key shows no characters, and its key file stands in for it", () => {
    const value = `${"k".repeat(20)}-made-up-${"z".repeat(20)}`;
    const withKey = serverConfigStatus({ FIRSTLINE_STORAGE_KEY: value }).flatMap((f) => f.vars);
    expect(withKey.find((v) => v.name === "FIRSTLINE_STORAGE_KEY")!.display).toBe("set");
    const viaFile = Object.fromEntries(
      serverConfigStatus({ FIRSTLINE_STORAGE_KEY_FILE: "/run/secrets/k" }).map((f) => [f.id, f]),
    );
    const key = viaFile.storage.vars.find((v) => v.name === "FIRSTLINE_STORAGE_KEY")!;
    expect(key.set).toBe(true);
    expect(key.display).toBe("via FIRSTLINE_STORAGE_KEY_FILE");
    expect(viaFile.storage.missing).not.toContain("FIRSTLINE_STORAGE_KEY");
    const none = Object.fromEntries(serverConfigStatus({}).map((f) => [f.id, f]));
    expect(none.storage.missing).toContain("FIRSTLINE_STORAGE_KEY");
  });
});
