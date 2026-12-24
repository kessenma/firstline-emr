import { describe, expect, test } from "bun:test";
import { SET_UP_AGAIN_DAYS, SET_UP_AGAIN_REMINDER_HOURS } from "./constants";
import {
  formatSetUpBy,
  parseSetUpAgainStatus,
  setUpAgainReminderText,
  setUpAgainStatusOf,
  setUpAgainText,
  setUpAgainWindow,
} from "./setUpAgain";

const H = 60 * 60 * 1000;
const t0 = new Date("2026-12-16T10:00:00.000Z");
const at = (hours: number) => new Date(t0.getTime() + hours * H);

describe("set up again after a backup code (D10)", () => {
  test("Kyle chose three days and a reminder a day before", () => {
    expect(SET_UP_AGAIN_DAYS).toBe(3);
    expect(SET_UP_AGAIN_REMINDER_HOURS).toBe(24);
  });

  test("nothing is asked without a backup code sign-in", () => {
    expect(setUpAgainWindow({ backupCodeUses: [], clearedAt: [at(-5)] }, at(1))).toBeNull();
  });

  test("a backup code starts three days", () => {
    const w = setUpAgainWindow(
      { backupCodeUses: [{ id: "a", usedAt: t0 }], clearedAt: [at(-100), null] },
      at(1),
    );
    expect(w?.startedBy).toBe("a");
    expect(w?.setUpBy.toISOString()).toBe(at(72).toISOString());
    expect(w?.overdue).toBe(false);
    expect(w?.remindNow).toBe(false);
  });

  test("the reminder is due in the last day, and the window ends after three", () => {
    const events = { backupCodeUses: [{ id: "a", usedAt: t0 }], clearedAt: [] };
    expect(setUpAgainWindow(events, at(47.9))?.remindNow).toBe(false);
    expect(setUpAgainWindow(events, at(48))?.remindNow).toBe(true);
    expect(setUpAgainWindow(events, at(71.9))?.overdue).toBe(false);
    const over = setUpAgainWindow(events, at(72));
    expect(over?.overdue).toBe(true);
    expect(over?.remindNow).toBe(false);
  });

  test("more backup codes don't extend it: the first one since the last sign of life counts", () => {
    const w = setUpAgainWindow(
      {
        backupCodeUses: [
          { id: "late", usedAt: at(70) },
          { id: "first", usedAt: t0 },
          { id: "middle", usedAt: at(30) },
        ],
        clearedAt: [],
      },
      at(80),
    );
    expect(w?.startedBy).toBe("first");
    expect(w?.overdue).toBe(true);
  });

  test("an authenticator or passkey sign-in, a new one, or a temporary code ends it", () => {
    const uses = [{ id: "a", usedAt: t0 }];
    expect(setUpAgainWindow({ backupCodeUses: uses, clearedAt: [at(2)] }, at(80))).toBeNull();
    expect(setUpAgainWindow({ backupCodeUses: uses, clearedAt: [t0] }, at(80))).toBeNull();
    // A backup code after that starts a new window.
    const again = setUpAgainWindow(
      { backupCodeUses: [...uses, { id: "b", usedAt: at(10) }], clearedAt: [at(2)] },
      at(11),
    );
    expect(again?.startedBy).toBe("b");
    expect(again?.setUpBy.toISOString()).toBe(at(82).toISOString());
  });

  test("the answer clients read", () => {
    const w = setUpAgainWindow({ backupCodeUses: [{ id: "a", usedAt: t0 }], clearedAt: [] }, at(1));
    const status = setUpAgainStatusOf(w);
    expect(status).toEqual({ setUpBy: at(72).toISOString(), overdue: false });
    expect(setUpAgainStatusOf(null)).toBeNull();
    expect(parseSetUpAgainStatus(status)).toEqual(status!);
    expect(parseSetUpAgainStatus({ setUpBy: "soon" })).toBeNull();
    expect(parseSetUpAgainStatus(undefined)).toBeNull();
    expect(parseSetUpAgainStatus({ setUpBy: at(1).toISOString(), overdue: "yes" })?.overdue).toBe(false);
  });

  test("wording", () => {
    const iso = at(72).toISOString();
    expect(setUpAgainText({ setUpBy: iso, overdue: false }, () => "Sat")).toBe(
      "Set up your authenticator again by Sat.",
    );
    expect(setUpAgainText({ setUpBy: iso, overdue: true })).toContain("to go on");
    expect(formatSetUpBy(iso, "en-US")).toMatch(/Dec/);
    expect(formatSetUpBy("not a date")).toBe("not a date");
    expect(setUpAgainReminderText(at(72), at(48))).toStartWith("About 24 hours left");
    expect(setUpAgainReminderText(at(72), at(71.5))).toStartWith("About 1 hour left");
    expect(setUpAgainReminderText(at(72), at(73))).toStartWith("About 1 hour left");
  });
});
