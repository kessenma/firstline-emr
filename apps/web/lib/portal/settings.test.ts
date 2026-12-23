// apps/web/lib/portal/settings.test.ts
//
// The pure rules of the portal settings (lib/portal/settingsRules.ts): reading a save, the
// session bounds, and who leaves the portal when a mode changes (D26). No database; the saves
// themselves are covered by settings.db.test.ts against a scratch Postgres.
import { describe, expect, test } from "bun:test";
import { SESSION_BOUNDS } from "@firstline/shared/patient-portal";
import {
  boundRangeText,
  leavingPortal,
  MODE_OPTIONS,
  modeTitle,
  parseMissionSettingsInput,
  parseOrgSettingsInput,
  sessionBoundProblem,
} from "./settingsRules";

describe("reading an organization save", () => {
  test("every field, within bounds", () => {
    expect(
      parseOrgSettingsInput({ defaultMode: "portal", idleMinutes: 45, maxHours: 24, noticeChoice: "clinic" }),
    ).toEqual({ ok: true, patch: { defaultMode: "portal", idleMinutes: 45, maxHours: 24, noticeChoice: "clinic" } });
  });

  test("a field left out keeps its value (empty patch)", () => {
    expect(parseOrgSettingsInput({})).toEqual({ ok: true, patch: {} });
  });

  test("refuses what isn't a mode, a whole number in range, or an object", () => {
    expect(parseOrgSettingsInput({ defaultMode: "sms" })).toEqual({ ok: false, errors: { defaultMode: "Not a mode." } });
    const r = parseOrgSettingsInput({ idleMinutes: 4, maxHours: 73 });
    expect(r.ok).toBe(false);
    expect(Object.keys(r.ok ? {} : r.errors).sort()).toEqual(["idleMinutes", "maxHours"]);
    expect(parseOrgSettingsInput({ idleMinutes: 30.5 }).ok).toBe(false);
    expect(parseOrgSettingsInput({ idleMinutes: "30" }).ok).toBe(false);
    // The organization has no "follow someone else": null is refused.
    expect(parseOrgSettingsInput({ idleMinutes: null }).ok).toBe(false);
    expect(parseOrgSettingsInput(null).ok).toBe(false);
    expect(parseOrgSettingsInput([]).ok).toBe(false);
    expect(parseOrgSettingsInput({ noticeBasedOn: "custom" }).ok).toBe(false);
  });

  test("the bounds' own ends are allowed", () => {
    const { idleMin, maxHours } = SESSION_BOUNDS;
    expect(parseOrgSettingsInput({ idleMinutes: idleMin.min, maxHours: maxHours.max }).ok).toBe(true);
    expect(parseOrgSettingsInput({ idleMinutes: idleMin.max, maxHours: maxHours.min }).ok).toBe(true);
  });
});

describe("reading a mission save", () => {
  test("null session lengths and notice choice follow the organization", () => {
    expect(
      parseMissionSettingsInput({ mode: "chooser", idleMinutes: null, maxHours: 6, noticeChoice: null }),
    ).toEqual({ ok: true, patch: { mode: "chooser", idleMinutes: null, maxHours: 6, noticeChoice: null } });
  });

  test("refusals name the field", () => {
    expect(parseMissionSettingsInput({ mode: "Portal" })).toEqual({ ok: false, errors: { mode: "Not a mode." } });
    expect(parseMissionSettingsInput({ maxHours: 0 })).toEqual({
      ok: false,
      errors: { maxHours: "A whole number from 1 to 72." },
    });
    expect(parseMissionSettingsInput({ noticeChoice: "loud" }).ok).toBe(false);
    expect(parseMissionSettingsInput("portal").ok).toBe(false);
  });
});

test("session bound problems and ranges come from SESSION_BOUNDS", () => {
  expect(sessionBoundProblem("idleMin", 5)).toBeNull();
  expect(sessionBoundProblem("idleMin", 241)).toBe("A whole number from 5 to 240.");
  expect(boundRangeText("idleMin")).toBe("5–240 minutes");
  expect(boundRangeText("maxHours")).toBe("1–72 hours");
});

test("mode words: Telegram first and named as today's way (D19)", () => {
  expect(MODE_OPTIONS.map((o) => o.value)).toEqual(["telegram", "portal", "chooser"]);
  expect(modeTitle("telegram")).toBe("Telegram chat (today)");
  expect(modeTitle("chooser")).toBe("Patient chooses");
  // Staff texts follow the privacy wording rules too (README → Privacy wording rules).
  const words = MODE_OPTIONS.map((o) => `${o.title} ${o.text}`).join(" ").toLowerCase();
  for (const banned of ["hack", "unsafe", "insecure", "secure", "encrypt", "complian"]) {
    expect(words).not.toContain(banned);
  }
});

describe("who leaves the portal (D26)", () => {
  const patients = [
    { id: "a", choice: null },
    { id: "b", choice: "portal" as const },
    { id: "c", choice: "telegram" as const },
  ];

  test("no change, nothing to do", () => {
    for (const mode of ["telegram", "portal", "chooser"] as const) {
      expect(leavingPortal(mode, mode, patients)).toEqual({ endSessions: [], skipDoorbells: [] });
    }
  });

  test("portal → Telegram: every sign-in ends, every doorbell is skipped", () => {
    expect(leavingPortal("portal", "telegram", patients)).toEqual({
      endSessions: ["a", "b", "c"],
      skipDoorbells: ["a", "b", "c"],
    });
  });

  test("chooser → Telegram: every sign-in ends; only those who picked the portal had doorbells", () => {
    expect(leavingPortal("chooser", "telegram", patients)).toEqual({
      endSessions: ["a", "b", "c"],
      skipDoorbells: ["b"],
    });
  });

  test("portal → chooser: sign-ins stay (they may sign in to choose); non-pickers' doorbells go", () => {
    expect(leavingPortal("portal", "chooser", patients)).toEqual({ endSessions: [], skipDoorbells: ["a", "c"] });
  });

  test("into the portal: nobody leaves, nothing is sent by itself", () => {
    expect(leavingPortal("telegram", "portal", patients)).toEqual({ endSessions: [], skipDoorbells: [] });
    expect(leavingPortal("telegram", "chooser", patients)).toEqual({ endSessions: [], skipDoorbells: [] });
    expect(leavingPortal("chooser", "portal", patients)).toEqual({ endSessions: [], skipDoorbells: [] });
  });
});
