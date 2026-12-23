// apps/web/lib/portal/session/session.test.ts
//
// The pure parts of portal sign-in: tokens and hashes, the device label, the page language,
// the pairing-start limit, the Origin check, cookie names, the channel rule for signing in, the
// bot's reply shapes and the sign-in texts the pages fill in.
import { describe, expect, test } from "bun:test";
import { PATIENT_LANGUAGES } from "@firstline/shared/org";
import { PORTAL_TEXTS, PORTAL_TIMINGS, fillText, portalText } from "@firstline/shared/patient-portal";
import {
  deviceLabelFromUserAgent,
  drawPairingCode,
  hashToken,
  isChatId,
  isTokenShape,
  newToken,
  sameHash,
} from "./tokens";
import { languageFromAcceptLanguage, languageFromParam, pageLanguage } from "./language";
import { allowPairingStart, pairingStartLimitSize, resetPairingStartLimit } from "./startLimit";
import { callerAddress, isSameOrigin, serverOrigin } from "./requestChecks";
import {
  PAIRING_COOKIE_PATH,
  SESSION_COOKIE,
  SESSION_COOKIE_HTTPS,
  portalCookiesSecure,
  readPortalToken,
  sessionCookieName,
} from "./cookie";
import { mayUsePortal } from "./access";
import { endTextFor, signedOutReason } from "./endTexts";
import { linkReply, notUsedReply, signInLinkUrl } from "../bot/link";
import { pairingQuestion } from "../bot/pairing";
import { pairingAnswered, pairingClosed } from "../bot/callback";

describe("tokens", () => {
  test("a new token is 43 base64url characters, never the same twice, and has the token shape", () => {
    const a = newToken();
    const b = newToken();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(a).not.toBe(b);
    expect(isTokenShape(a)).toBe(true);
  });

  test("the hash is SHA-256 hex and differs from the token", () => {
    const t = newToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toBe(t);
  });

  test("odd values aren't tokens", () => {
    for (const v of [undefined, null, 1, {}, "", "short", "a".repeat(39), "a".repeat(65), `${"a".repeat(42)}!`]) {
      expect(isTokenShape(v)).toBe(false);
    }
  });

  test("sameHash compares hex hashes only", () => {
    const h = hashToken("x");
    expect(sameHash(h, hashToken("x"))).toBe(true);
    expect(sameHash(h, hashToken("y"))).toBe(false);
    expect(sameHash(h, "nothex")).toBe(false);
  });

  test("pairing codes are six digits, leading zeros kept", () => {
    for (let i = 0; i < 200; i++) expect(drawPairingCode()).toMatch(/^[0-9]{6}$/);
  });

  test("chat ids are decimal strings", () => {
    expect(isChatId("900000100")).toBe(true);
    expect(isChatId("-100123")).toBe(true);
    expect(isChatId(900000100)).toBe(false);
    expect(isChatId("12a")).toBe(false);
    expect(isChatId("")).toBe(false);
  });
});

describe("device label", () => {
  const cases: [string, string][] = [
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36",
      "Chrome · Windows",
    ],
    [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      "Safari · iPhone",
    ],
    ["Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36", "Chrome · Android"],
    ["Mozilla/5.0 (Macintosh; Intel Mac OS X 14.0; rv:132.0) Gecko/20100101 Firefox/132.0", "Firefox · Mac"],
    [
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36 Edg/131.0",
      "Edge · Windows",
    ],
    ["curl/8.0", "Web browser"],
    ["", "Web browser"],
  ];
  for (const [ua, label] of cases) {
    test(`${label}`, () => expect(deviceLabelFromUserAgent(ua)).toBe(label));
  }

  test("never echoes the header: only known names come out", () => {
    expect(deviceLabelFromUserAgent("Visit evil.example Chrome/1 <b>Windows</b>")).toBe("Chrome · Windows");
    expect(deviceLabelFromUserAgent(null)).toBe("Web browser");
  });
});

describe("page language", () => {
  test("from the link's lang: tag or name", () => {
    expect(languageFromParam("ar")).toBe("Arabic");
    expect(languageFromParam("Farsi")).toBe("Farsi");
    expect(languageFromParam("PS")).toBe("Pashto");
    expect(languageFromParam("kurdish")).toBeNull();
    expect(languageFromParam(["ar"])).toBeNull();
  });

  test("from Accept-Language, by quality, first of the eight", () => {
    expect(languageFromAcceptLanguage("de-DE,de;q=0.9,fr;q=0.8,en;q=0.7")).toBe("French");
    expect(languageFromAcceptLanguage("en;q=0.5, ur-PK")).toBe("Urdu");
    expect(languageFromAcceptLanguage("de")).toBeNull();
    expect(languageFromAcceptLanguage("tr;q=0")).toBeNull();
  });

  test("lang wins over the browser; English last", () => {
    expect(pageLanguage("es", "fr")).toBe("Spanish");
    expect(pageLanguage(undefined, "fa-IR")).toBe("Farsi");
    expect(pageLanguage(undefined, null)).toBe("English");
  });
});

describe("pairing-start limit per address", () => {
  test(`${PORTAL_TIMINGS.pairingStartsPerIp} starts in the window, then refused; a new window starts over`, () => {
    resetPairingStartLimit();
    const t0 = 1_000_000;
    for (let i = 0; i < PORTAL_TIMINGS.pairingStartsPerIp; i++) expect(allowPairingStart("198.51.100.1", t0 + i)).toBe(true);
    expect(allowPairingStart("198.51.100.1", t0 + 100)).toBe(false);
    expect(allowPairingStart("198.51.100.2", t0 + 100)).toBe(true);
    expect(allowPairingStart("198.51.100.1", t0 + PORTAL_TIMINGS.pairingStartWindowMin * 60_000)).toBe(true);
  });

  test("the map stays bounded", () => {
    resetPairingStartLimit();
    for (let i = 0; i < 10_050; i++) allowPairingStart(`10.0.${Math.floor(i / 250)}.${i % 250}`, 5_000 + i);
    expect(pairingStartLimitSize()).toBeLessThanOrEqual(10_001);
    resetPairingStartLimit();
  });

  test("the caller's address comes from the proxy headers", () => {
    expect(callerAddress(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe("203.0.113.7");
    expect(callerAddress(new Headers({ "x-real-ip": "203.0.113.8" }))).toBe("203.0.113.8");
    expect(callerAddress(new Headers())).toBe("unknown");
  });
});

describe("Origin check", () => {
  const base = "https://clinic.example.org";
  test("only this server's own origin passes", () => {
    expect(serverOrigin(base)).toBe("https://clinic.example.org");
    expect(isSameOrigin(new Headers({ origin: "https://clinic.example.org" }), base)).toBe(true);
    expect(isSameOrigin(new Headers({ origin: "https://evil.example" }), base)).toBe(false);
    expect(isSameOrigin(new Headers({ origin: "http://clinic.example.org" }), base)).toBe(false);
    expect(isSameOrigin(new Headers({ origin: "https://clinic.example.org.evil.example" }), base)).toBe(false);
    expect(isSameOrigin(new Headers({ origin: "null" }), base)).toBe(false);
    expect(isSameOrigin(new Headers(), base)).toBe(false);
  });
  test("a port is part of the origin", () => {
    expect(isSameOrigin(new Headers({ origin: "http://localhost:3523" }), "http://localhost:3523/")).toBe(true);
    expect(isSameOrigin(new Headers({ origin: "http://localhost:3000" }), "http://localhost:3523")).toBe(false);
  });
});

describe("cookies", () => {
  test("__Host- on https, plain on http", () => {
    expect(portalCookiesSecure("https://x.example")).toBe(true);
    expect(portalCookiesSecure("http://localhost:3523")).toBe(false);
    expect(sessionCookieName(true)).toBe(SESSION_COOKIE_HTTPS);
    expect(sessionCookieName(false)).toBe(SESSION_COOKIE);
    expect(SESSION_COOKIE_HTTPS).toBe("__Host-fl_portal");
    expect(PAIRING_COOKIE_PATH).toBe("/api/portal/sign-in");
  });

  test("reads only its own cookie, and only a token-shaped value", () => {
    const token = newToken();
    const jar = (values: Record<string, string>) => ({
      get: (name: string) => (name in values ? { value: values[name]! } : undefined),
    });
    expect(readPortalToken(jar({ fl_portal: token }), false)).toBe(token);
    expect(readPortalToken(jar({ fl_portal: token }), true)).toBeNull();
    expect(readPortalToken(jar({ "__Host-fl_portal": token }), true)).toBe(token);
    expect(readPortalToken(jar({ "next-auth.session-token": token }), false)).toBeNull();
    expect(readPortalToken(jar({ fl_portal: "x" }), false)).toBeNull();
  });
});

describe("who may sign in", () => {
  const facts = (over: Partial<Parameters<typeof mayUsePortal>[0]>) => ({
    found: true,
    hasTelegramChat: true,
    missionMode: null,
    orgDefaultMode: "telegram" as const,
    choice: null,
    ...over,
  });
  test("portal and chooser missions, with a chat", () => {
    expect(mayUsePortal(facts({ missionMode: "portal" }))).toBe(true);
    expect(mayUsePortal(facts({ missionMode: "chooser" }))).toBe(true);
    expect(mayUsePortal(facts({ missionMode: "chooser", choice: "telegram" }))).toBe(true);
    expect(mayUsePortal(facts({ missionMode: null, orgDefaultMode: "portal" }))).toBe(true);
  });
  test("Telegram missions, the default, no chat, no patient: never", () => {
    expect(mayUsePortal(facts({ missionMode: "telegram" }))).toBe(false);
    expect(mayUsePortal(facts({}))).toBe(false);
    expect(mayUsePortal(facts({ missionMode: "portal", hasTelegramChat: false }))).toBe(false);
    expect(mayUsePortal(facts({ missionMode: "portal", found: false }))).toBe(false);
  });
});

describe("bot replies", () => {
  test("the link: text with the minutes, the URL on a button, the token after #", () => {
    const url = signInLinkUrl("https://clinic.example.org/", "TOKEN", "Arabic");
    expect(url).toBe("https://clinic.example.org/portal/open?lang=ar#TOKEN");
    expect(signInLinkUrl("https://c.example", "T", "English")).toBe("https://c.example/portal/open#T");
    const reply = linkReply({ language: "French", clinic: "Hope Clinic", url });
    expect(reply.text).toContain("Hope Clinic");
    expect(reply.text).toContain(String(PORTAL_TIMINGS.linkTtlMin));
    expect(reply.text).not.toContain("{");
    expect(reply.urlButton).toEqual({ label: "Ouvrir mon portail", url });
    expect(notUsedReply("English")).toEqual({ text: "The portal isn't used for your care right now." });
  });

  test("the pairing question names the device; Yes and No carry pp:y / pp:n (≤ 64 bytes)", () => {
    const id = crypto.randomUUID();
    const q = pairingQuestion("English", id, "Chrome · Windows");
    expect(q.matched).toBe(true);
    expect(q.reply?.text).toBe(
      "Sign in on Chrome · Windows? Only say yes if that screen is in front of you now.",
    );
    const row = q.reply!.callbackButtons![0]!;
    expect(row).toEqual([
      { text: "Yes, it's me", data: `pp:y:${id}` },
      { text: "No", data: `pp:n:${id}` },
    ]);
    for (const b of row) expect(new TextEncoder().encode(b.data).length).toBeLessThanOrEqual(64);
  });

  test("after the tap: the edit says what happened", () => {
    expect(pairingAnswered("English", true, "Safari · iPhone")).toEqual({
      answer: "Signed in on Safari · iPhone.",
      editText: "Signed in on Safari · iPhone.",
    });
    expect(pairingAnswered("English", false, "x").editText).toBe("Not signed in.");
    expect(pairingClosed("Spanish").editText).toContain("ya no está abierta");
  });
});

describe("sign-in texts", () => {
  const signIn = PORTAL_TEXTS.signIn;

  test("every text is in all eight languages and only English is reviewed", () => {
    expect(signIn.untranslated).toEqual([]);
    expect(signIn.reviewed).toEqual(["English"]);
    for (const [key, entry] of Object.entries(signIn.texts)) {
      for (const l of PATIENT_LANGUAGES) expect(typeof (entry as Record<string, string>)[l], `${key} ${l}`).toBe("string");
    }
  });

  test("the expiry texts state the mission's numbers, in every language", () => {
    for (const language of PATIENT_LANGUAGES) {
      const idle = endTextFor({ reason: "idle", idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language });
      expect(idle, language).toContain("45");
      const max = endTextFor({ reason: "max_age", idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language });
      expect(max, language).toContain("8");
      const one = endTextFor({ reason: "max_age", idleMinutes: 45, maxHours: 1, clinic: "Hope Clinic", language });
      expect(one, language).not.toContain("{");
      const mode = endTextFor({ reason: "mode_changed", idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language });
      expect(mode, language).toContain("Hope Clinic");
      for (const reason of [null, "signed_out", "signed_out_everywhere", "relinked", "admin_ended"] as const) {
        const text = endTextFor({ reason, idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language });
        expect(text.length, `${reason} ${language}`).toBeGreaterThan(0);
        expect(text, `${reason} ${language}`).not.toContain("{");
      }
    }
  });

  test("English wording of the flows in the plan", () => {
    expect(portalText("signIn", "openUsed", "English")).toBe(
      "This link was already used or is too old. Ask the bot for a new one.",
    );
    expect(portalText("signIn", "signInDenied", "English")).toContain("Not approved in Telegram");
    expect(fillText(portalText("signIn", "endIdle", "English"), { minutes: 30 })).toBe(
      "You were signed out after 30 minutes without use.",
    );
  });

  test("signed out from another device: its own text; the device that signed out keeps its own", () => {
    // Where the signed-out page got the reason decides: the cookie's row (another device ended
    // it), or the address (this device's own Sign out, which cleared its cookie).
    expect(signedOutReason("signed_out", null)).toEqual({ reason: "signed_out", endedElsewhere: true });
    expect(signedOutReason("signed_out_everywhere", "signed_out")).toEqual({ reason: "signed_out_everywhere", endedElsewhere: true });
    expect(signedOutReason(null, "signed_out")).toEqual({ reason: "signed_out", endedElsewhere: false });
    expect(signedOutReason(undefined, null)).toEqual({ reason: null, endedElsewhere: false });
    const at = (reason: "signed_out" | "signed_out_everywhere", endedElsewhere: boolean, language: (typeof PATIENT_LANGUAGES)[number] = "English") =>
      endTextFor({ reason, idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language, endedElsewhere });
    expect(at("signed_out", false)).toBe("You signed out.");
    expect(at("signed_out_everywhere", false)).toBe("You signed out on every device.");
    expect(at("signed_out", true)).toBe("You were signed out from another device.");
    expect(at("signed_out_everywhere", true)).toBe("You were signed out from another device.");
    // Not given: as before (the device's own sign-out).
    expect(endTextFor({ reason: "signed_out", idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language: "English" })).toBe(
      "You signed out.",
    );
    // Only the two sign-outs change; every other reason reads the same wherever it is read.
    for (const reason of ["idle", "max_age", "mode_changed", "relinked", "admin_ended", null] as const) {
      const args = { reason, idleMinutes: 45, maxHours: 8, clinic: "Hope Clinic", language: "English" as const };
      expect(endTextFor({ ...args, endedElsewhere: true }), String(reason)).toBe(endTextFor(args));
    }
    for (const language of PATIENT_LANGUAGES) {
      const elsewhere = at("signed_out", true, language);
      expect(elsewhere, language).toBe(portalText("signIn", "endElsewhere", language));
      expect(elsewhere, language).not.toBe(at("signed_out", false, language));
      expect(elsewhere, language).not.toBe(at("signed_out_everywhere", false, language));
    }
  });
});
