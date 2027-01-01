import { describe, expect, test } from "bun:test";
import { buildChecklist, parseChecklistAction, type SetupFacts } from "./setupChecklist";

const base: SetupFacts = {
  env: {},
  orgName: null,
  telegramBotsUp: false,
  staffBotOnline: false,
  adminHasTwoFactor: false,
  staffCount: 0,
  recentBackup: false,
  manual: {},
  hidden: false,
};

describe("buildChecklist", () => {
  test("a fresh server has nothing done", () => {
    const c = buildChecklist(base);
    expect(c.doneCount).toBe(0);
    expect(c.total).toBe(11);
    expect(c.complete).toBe(false);
  });

  test("the patient bot needs both settings and a running telegram-bots container", () => {
    const env = { TELEGRAM_BOT_TOKEN: "1:abc", NEXT_PUBLIC_TELEGRAM_BOT_NAME: "ClinicBot" };
    const down = buildChecklist({ ...base, env }).steps.find((s) => s.id === "patient-bot")!;
    expect(down.done).toBe(false);
    expect(down.detail).toContain("isn't answering");
    const up = buildChecklist({ ...base, env, telegramBotsUp: true }).steps.find((s) => s.id === "patient-bot")!;
    expect(up.done).toBe(true);
    const half = buildChecklist({ ...base, env: { TELEGRAM_BOT_TOKEN: "1:abc" }, telegramBotsUp: true });
    expect(half.steps.find((s) => s.id === "patient-bot")!.done).toBe(false);
  });

  test("the preset step (org-modules D18): not done until a preset is applied; it opens Modules", () => {
    const none = buildChecklist(base).steps.find((s) => s.id === "modules")!;
    expect(none.title).toBe("What kind of organization is this?");
    expect(none.done).toBe(false);
    expect(none.manual).toBe(false);
    expect(none.target).toEqual({ kind: "section", section: "modules" });
    // Right after the name, before the bots.
    expect(buildChecklist(base).steps.map((s) => s.id).slice(0, 3)).toEqual(["org-name", "modules", "patient-bot"]);
    const chosen = buildChecklist({ ...base, modulePreset: "telehealth" }).steps.find((s) => s.id === "modules")!;
    expect(chosen.done).toBe(true);
    expect(chosen.detail).toBe("Telehealth. Change it, or any switch, under Modules.");
  });

  test("manual steps carry who ticked them", () => {
    const at = new Date("2026-12-12T10:00:00Z");
    const c = buildChecklist({ ...base, manual: { "coolify-secured": { doneAt: at, doneByName: "Ada L" } } });
    const s = c.steps.find((x) => x.id === "coolify-secured")!;
    expect(s.done).toBe(true);
    expect(s.manual).toBe(true);
    expect(s.doneByName).toBe("Ada L");
    expect(s.doneAt).toBe(at.toISOString());
  });

  test("everything done is complete", () => {
    const now = { doneAt: new Date(), doneByName: null };
    const c = buildChecklist({
      env: {
        TELEGRAM_BOT_TOKEN: "1:abc",
        NEXT_PUBLIC_TELEGRAM_BOT_NAME: "ClinicBot",
        RESEND_API_KEY: "re_x",
        EMAIL_FROM_ADDRESS: "a@b.org",
      },
      orgName: "Clinic",
      modulePreset: "surgical",
      telegramBotsUp: true,
      staffBotOnline: true,
      push: { enabled: true, registered: true, checkOk: true },
      adminHasTwoFactor: true,
      staffCount: 3,
      recentBackup: true,
      manual: { "coolify-secured": now, "restore-tested": now },
      hidden: false,
    });
    expect(c.complete).toBe(true);
    expect(c.visible).toBe(false);
    expect(c.steps.find((s) => s.id === "staff")!.detail).toBe("3 staff accounts so far.");
  });

  test("visible until hidden or finished; 'show again' brings a finished one back", () => {
    expect(buildChecklist(base).visible).toBe(true);
    expect(buildChecklist({ ...base, hidden: true }).visible).toBe(false);
    const allDone = { doneAt: new Date(), doneByName: null };
    const done: SetupFacts = {
      ...base,
      env: { TELEGRAM_BOT_TOKEN: "1:a", NEXT_PUBLIC_TELEGRAM_BOT_NAME: "B", RESEND_API_KEY: "r", EMAIL_FROM_ADDRESS: "a@b.org" },
      orgName: "Clinic",
      modulePreset: "both",
      telegramBotsUp: true,
      staffBotOnline: true,
      push: { enabled: true, registered: true, checkOk: true },
      adminHasTwoFactor: true,
      staffCount: 1,
      recentBackup: true,
      manual: { "coolify-secured": allDone, "restore-tested": allDone },
    };
    expect(buildChecklist(done).visible).toBe(false);
    expect(buildChecklist({ ...done, shown: true }).visible).toBe(true);
    expect(buildChecklist({ ...done, shown: true, hidden: true }).visible).toBe(false);
  });
});

describe("iPhone push step", () => {
  const step = (push?: SetupFacts["push"]) => buildChecklist({ ...base, push }).steps.find((s) => s.id === "push")!;

  test("its own step, right after the staff bot, opening Notifications", () => {
    const ids = buildChecklist(base).steps.map((s) => s.id);
    expect(ids.indexOf("push")).toBe(ids.indexOf("staff-bot") + 1);
    expect(step().target).toEqual({ kind: "section", section: "notifications" });
  });

  test("done only when on, registered and the last check passed", () => {
    expect(step().done).toBe(false);
    expect(step().detail).toContain("Off until you turn it on");
    expect(step({ enabled: true, registered: false, checkOk: false }).detail).toContain("isn't registered");
    expect(step({ enabled: true, registered: true, checkOk: false }).detail).toContain("didn't pass");
    expect(step({ enabled: true, registered: true, checkOk: false }).done).toBe(false);
    expect(step({ enabled: true, registered: true, checkOk: true }).done).toBe(true);
  });
});

describe("secure Coolify step", () => {
  test("says what's left once Coolify has an HTTPS address", () => {
    const http = buildChecklist({ ...base, env: { FIRSTLINE_COOLIFY_URL: "http://203.0.113.5:8000" } });
    expect(http.steps.find((s) => s.id === "coolify-secured")!.detail).toContain("Give Coolify its own domain");
    const https = buildChecklist({ ...base, env: { FIRSTLINE_COOLIFY_URL: "https://coolify.example.org" } });
    const s = https.steps.find((x) => x.id === "coolify-secured")!;
    expect(s.detail).toContain("Close port 8000");
    expect(s.done).toBe(false);
  });
});

describe("parseChecklistAction", () => {
  test("accepts only known actions and manual steps", () => {
    expect(parseChecklistAction({ action: "hide" })).toEqual({ action: "hide" });
    expect(parseChecklistAction({ action: "tick", step: "restore-tested" })).toEqual({
      action: "tick",
      step: "restore-tested",
    });
    expect(parseChecklistAction({ action: "tick", step: "backup" })).toBeNull();
    expect(parseChecklistAction({ action: "drop" })).toBeNull();
    expect(parseChecklistAction(null)).toBeNull();
  });
});
