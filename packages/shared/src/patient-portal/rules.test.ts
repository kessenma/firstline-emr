// packages/shared/src/patient-portal/rules.test.ts
import { describe, expect, test } from "bun:test";
import {
  PORTAL_CALLBACKS,
  PORTAL_TIMINGS,
  SESSION_BOUNDS,
  checkNoticeText,
  clampSessionBound,
  decideChannel,
  fillNoticeText,
  normalizePairingCode,
  parsePortalCallback,
  resolveSessionLengths,
  toNoticeBoilerplate,
  toNoticeTextChoice,
  toPortalMode,
} from "./rules";
import { PORTAL_BOT_ROUTES, PORTAL_ROUTES, PORTAL_STAFF_ROUTES } from "./routes";
import { PORTAL_DOCS_LINKS, portalDocsUrl } from "./docsLinks";
import type { ChannelChoice, PatientChannel, PortalMode } from "./types";

describe("decideChannel: every row of README → Which channel", () => {
  const modes: PortalMode[] = ["telegram", "portal", "chooser"];
  const choices: (ChannelChoice | null)[] = [null, "telegram", "portal"];

  /** The README table, written out on its own. */
  function expected(mode: PortalMode, choice: ChannelChoice | null): PatientChannel {
    if (mode === "telegram") return "telegram";
    if (mode === "portal") return "portal";
    return choice === "portal" ? "portal" : "telegram";
  }

  test("no Telegram chat → none, whatever the mode or choice", () => {
    for (const missionMode of [null, ...modes]) {
      for (const orgDefaultMode of modes) {
        for (const choice of choices) {
          expect(
            decideChannel({ hasTelegramChat: false, missionMode, orgDefaultMode, choice }),
          ).toBe("none");
        }
      }
    }
  });

  test("a mission's mode decides; the organization default does not matter", () => {
    for (const missionMode of modes) {
      for (const orgDefaultMode of modes) {
        for (const choice of choices) {
          expect(
            decideChannel({ hasTelegramChat: true, missionMode, orgDefaultMode, choice }),
          ).toBe(expected(missionMode, choice));
        }
      }
    }
  });

  test("no mission → the organization default decides", () => {
    for (const orgDefaultMode of modes) {
      for (const choice of choices) {
        expect(
          decideChannel({ hasTelegramChat: true, missionMode: null, orgDefaultMode, choice }),
        ).toBe(expected(orgDefaultMode, choice));
      }
    }
  });

  test.each([
    ["telegram", null, "telegram"],
    ["portal", null, "portal"],
    ["chooser", "portal", "portal"],
    ["chooser", "telegram", "telegram"],
    ["chooser", null, "telegram"],
  ] as const)("mode %s, choice %s → %s", (mode, choice, channel) => {
    expect(
      decideChannel({ hasTelegramChat: true, missionMode: mode, orgDefaultMode: "telegram", choice }),
    ).toBe(channel);
  });

  test("a choice made earlier does not matter outside chooser", () => {
    expect(
      decideChannel({
        hasTelegramChat: true,
        missionMode: "telegram",
        orgDefaultMode: "portal",
        choice: "portal",
      }),
    ).toBe("telegram");
  });

  test("defaults (no settings rows anywhere) give telegram (D19)", () => {
    expect(
      decideChannel({
        hasTelegramChat: true,
        missionMode: toPortalMode(undefined),
        orgDefaultMode: toPortalMode(null),
        choice: null,
      }),
    ).toBe("telegram");
  });
});

describe("toPortalMode", () => {
  test("known words pass, anything else is telegram", () => {
    expect(toPortalMode("portal")).toBe("portal");
    expect(toPortalMode("chooser")).toBe("chooser");
    expect(toPortalMode("telegram")).toBe("telegram");
    for (const v of [null, undefined, "", "Portal", " portal", 3, {}]) {
      expect(toPortalMode(v)).toBe("telegram");
    }
  });
});

describe("normalizePairingCode", () => {
  test.each([
    ["123456", "123456"],
    ["  123456  ", "123456"],
    ["123 456", "123456"],
    ["1 2 3 4 5 6", "123456"],
    ["123\u00A0456", "123456"],
    ["١٢٣٤٥٦", "123456"],
    ["٠٩٨ ٧٦٥", "098765"],
    ["۱۲۳۴۵۶", "123456"],
    ["12٣4۵6", "123456"],
    ["/start pp_123456", "123456"],
    ["/start  pp_654321", "654321"],
    ["/START PP_000111", "000111"],
    ["000000", "000000"],
  ])("%p → %p", (raw, code) => {
    expect(normalizePairingCode(raw)).toBe(code);
  });

  test.each([
    "",
    "12345",
    "1234567",
    "12345a",
    "abcdef",
    "123-456",
    "123.456",
    "+123456",
    "pp_123456",
    "/start 123456",
    "/start pp_12345",
    "/start pp_1234567",
    "/start pp_abcdef",
    "/start portal",
    "/portal",
    "hello 123456",
    "123456 thanks",
    "１２３４５６",
    "1".repeat(70),
  ])("refuses %p", (raw) => {
    expect(normalizePairingCode(raw)).toBeNull();
  });

  test("refuses what isn't text", () => {
    for (const v of [null, undefined, 123456, {}, []]) expect(normalizePairingCode(v)).toBeNull();
  });
});

describe("session bounds", () => {
  test("constants as the contract says", () => {
    expect(SESSION_BOUNDS).toEqual({
      idleMin: { min: 5, max: 240, default: 30 },
      maxHours: { min: 1, max: 72, default: 12 },
    });
  });

  test("clampSessionBound clamps, rounds and defaults", () => {
    expect(clampSessionBound("idleMin", 30)).toBe(30);
    expect(clampSessionBound("idleMin", 1)).toBe(5);
    expect(clampSessionBound("idleMin", 1000)).toBe(240);
    expect(clampSessionBound("idleMin", 29.6)).toBe(30);
    expect(clampSessionBound("idleMin", null)).toBe(30);
    expect(clampSessionBound("idleMin", Number.NaN)).toBe(30);
    expect(clampSessionBound("idleMin", "60")).toBe(30);
    expect(clampSessionBound("maxHours", 0)).toBe(1);
    expect(clampSessionBound("maxHours", -5)).toBe(1);
    expect(clampSessionBound("maxHours", 72)).toBe(72);
    expect(clampSessionBound("maxHours", 73)).toBe(72);
    expect(clampSessionBound("maxHours", Number.POSITIVE_INFINITY)).toBe(12);
    expect(clampSessionBound("maxHours", undefined)).toBe(12);
  });

  test("resolveSessionLengths: mission, then organization, then default", () => {
    expect(resolveSessionLengths(null, null)).toEqual({ idleMinutes: 30, maxHours: 12 });
    expect(resolveSessionLengths({ idleMinutes: 60, maxHours: 24 }, null)).toEqual({
      idleMinutes: 60,
      maxHours: 24,
    });
    expect(
      resolveSessionLengths(
        { idleMinutes: 60, maxHours: 24 },
        { idleMinutes: 10, maxHours: null },
      ),
    ).toEqual({ idleMinutes: 10, maxHours: 24 });
    expect(
      resolveSessionLengths({ idleMinutes: 1, maxHours: 500 }, { idleMinutes: null, maxHours: null }),
    ).toEqual({ idleMinutes: 5, maxHours: 72 });
  });
});

describe("PORTAL_TIMINGS", () => {
  test("values as the contract says", () => {
    expect(PORTAL_TIMINGS).toEqual({
      linkTtlMin: 10,
      maxLiveLinks: 3,
      pairingTtlMin: 5,
      maxBadCodes: 5,
      badCodeWindowMin: 15,
      pairingStartsPerIp: 10,
      pairingStartWindowMin: 10,
      doorbellGatherMin: 2,
      presenceWindowMin: 2,
      doorbellRecheckMin: 1,
      doorbellRemindAfterHours: 6,
      doorbellMaxPerDay: 4,
      portalReplyEveryMin: 10,
      pollEverySec: 10,
      pairingPollSec: 2,
      tickEveryMs: 15_000,
      tickMaxNotices: 20,
    });
  });
});

describe("checkNoticeText", () => {
  test("accepts a plain text and one with {clinic}, trimmed", () => {
    expect(checkNoticeText("  Hello, new message.  ")).toEqual({
      ok: true,
      text: "Hello, new message.",
    });
    expect(checkNoticeText("{clinic} wrote to you.\nOpen the portal.")).toEqual({
      ok: true,
      text: "{clinic} wrote to you.\nOpen the portal.",
    });
  });

  test("length: 1 to 300 characters after trimming", () => {
    expect(checkNoticeText("   ")).toEqual({ ok: false, problem: "empty" });
    expect(checkNoticeText("")).toEqual({ ok: false, problem: "empty" });
    expect(checkNoticeText(null)).toEqual({ ok: false, problem: "empty" });
    expect(checkNoticeText("a".repeat(300)).ok).toBe(true);
    expect(checkNoticeText("a".repeat(301))).toEqual({ ok: false, problem: "too_long" });
    // Counted in characters, not UTF-16 units.
    expect(checkNoticeText("😀".repeat(300)).ok).toBe(true);
  });

  test("{clinic} is the only placeholder", () => {
    for (const text of ["Hi {name}", "Hi {Clinic}", "Hi { clinic }", "Hi {clinic", "Hi }", "{}"]) {
      expect(checkNoticeText(text)).toEqual({ ok: false, problem: "unknown_placeholder" });
    }
  });

  test("no addresses", () => {
    for (const text of [
      "See https://x.example",
      "See HTTP now",
      "Go to www.example.org",
      "Join t.me/somebot",
      "Join T.ME/somebot",
    ]) {
      expect(checkNoticeText(text)).toEqual({ ok: false, problem: "link" });
    }
    // "t.me" inside a word is not an address.
    expect(checkNoticeText("Don't forget.meet us").ok).toBe(true);
  });

  test("no line holding only the placeholder", () => {
    expect(checkNoticeText("New message.\n{clinic}\nOpen the portal.")).toEqual({
      ok: false,
      problem: "placeholder_only_line",
    });
    expect(checkNoticeText("{clinic}")).toEqual({ ok: false, problem: "placeholder_only_line" });
    expect(checkNoticeText("New message.\n  {clinic}  ")).toEqual({
      ok: false,
      problem: "placeholder_only_line",
    });
  });
});

describe("fillNoticeText", () => {
  test("fills every {clinic}", () => {
    expect(fillNoticeText("{clinic}: news from {clinic}", { clinic: " Hope Clinic " })).toBe(
      "Hope Clinic: news from Hope Clinic",
    );
    expect(fillNoticeText("No placeholder", { clinic: "X" })).toBe("No placeholder");
  });

  test("a clinic name with $ patterns is copied as it is", () => {
    expect(fillNoticeText("From {clinic}", { clinic: "A $& B $1" })).toBe("From A $& B $1");
  });
});

describe("notice choice words", () => {
  test("toNoticeTextChoice", () => {
    expect(toNoticeTextChoice("custom")).toBe("custom");
    expect(toNoticeTextChoice("care_team")).toBe("care_team");
    expect(toNoticeTextChoice("other")).toBe("plain");
    expect(toNoticeTextChoice(null)).toBe("plain");
  });

  test("toNoticeBoilerplate", () => {
    expect(toNoticeBoilerplate("clinic")).toBe("clinic");
    expect(toNoticeBoilerplate("custom")).toBeNull();
    expect(toNoticeBoilerplate(null)).toBeNull();
  });
});

describe("callback data", () => {
  const pairingId = "11111111-2222-4333-8444-555555555555";

  test("round trip", () => {
    expect(parsePortalCallback(PORTAL_CALLBACKS.open)).toEqual({ kind: "open" });
    expect(parsePortalCallback(PORTAL_CALLBACKS.pairingYes(pairingId))).toEqual({
      kind: "pairing",
      answer: "yes",
      pairingId,
    });
    expect(parsePortalCallback(PORTAL_CALLBACKS.pairingNo(pairingId))).toEqual({
      kind: "pairing",
      answer: "no",
      pairingId,
    });
    expect(parsePortalCallback(PORTAL_CALLBACKS.choosePortal)).toEqual({
      kind: "choose",
      channel: "portal",
    });
    expect(parsePortalCallback(PORTAL_CALLBACKS.chooseTelegram)).toEqual({
      kind: "choose",
      channel: "telegram",
    });
  });

  test("Telegram's 64-byte limit holds for every button", () => {
    const all = [
      PORTAL_CALLBACKS.open,
      PORTAL_CALLBACKS.pairingYes(pairingId),
      PORTAL_CALLBACKS.pairingNo(pairingId),
      PORTAL_CALLBACKS.choosePortal,
      PORTAL_CALLBACKS.chooseTelegram,
    ];
    for (const data of all) expect(new TextEncoder().encode(data).length).toBeLessThanOrEqual(64);
  });

  test("anything else is not a portal callback", () => {
    for (const data of [
      "",
      "pp:",
      "pp:openx",
      "pp:y:",
      "pp:y:not-a-uuid",
      "pp:x:" + pairingId,
      "pp:ch:sms",
      "sb:approve:1",
      null,
      42,
    ]) {
      expect(parsePortalCallback(data)).toBeNull();
    }
  });
});

describe("routes and docs links", () => {
  test("builders encode ids", () => {
    expect(PORTAL_ROUTES.api.pairingStatus("a/b?c")).toBe("/api/portal/sign-in/pairing/a%2Fb%3Fc");
    expect(PORTAL_ROUTES.api.media("k 1&x")).toBe("/api/portal/media?key=k%201%26x");
    expect(PORTAL_ROUTES.pages.openWithToken("t#1")).toBe("/portal/open#t%231");
    expect(PORTAL_STAFF_ROUTES.chartChanges("p1")).toBe("/api/patient/p1/chart-changes");
    expect(PORTAL_STAFF_ROUTES.chartChanges("p1", "i/2")).toBe(
      "/api/patient/p1/chart-changes?target=i%2F2",
    );
    expect(PORTAL_STAFF_ROUTES.noticeTexts("org")).toBe("/api/admin/portal/notice-texts?scope=org");
  });

  test("portal API under /api/portal/, bot routes under /api/portal-bot/", () => {
    for (const value of Object.values(PORTAL_ROUTES.api)) {
      const path = typeof value === "function" ? value("x") : value;
      expect(path.startsWith("/api/portal/")).toBe(true);
    }
    for (const value of Object.values(PORTAL_ROUTES.pages)) {
      const path = typeof value === "function" ? value("x") : value;
      expect(path === "/portal" || path.startsWith("/portal/")).toBe(true);
    }
    for (const path of Object.values(PORTAL_BOT_ROUTES)) {
      expect(path.startsWith("/api/portal-bot/")).toBe(true);
    }
  });

  test("docs links as docs.md says", () => {
    expect(PORTAL_DOCS_LINKS).toEqual({
      adminPage: "/admin/patient-portal/",
      countryRules: "/admin/patient-portal/#check-your-countrys-rules",
      patientHelp: "/patients/portal/",
      staffPage: "/clinicians/portal-patients/",
    });
    expect(portalDocsUrl("patientHelp")).toBe("https://docs.firstline.care/patients/portal/");
  });
});
