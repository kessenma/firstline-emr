// What the web's What's new page and the menu's dot show (lib/whatsNew/view.ts), on the
// committed fixture (packages/shared/src/whatsNew/fixture.json): never the generated file, which
// isn't committed and which CI doesn't make. The page's look is drawn once with
// renderToStaticMarkup to show the rules reach the screen (whats-new-in-the-apps.md W2, W3, W5,
// W6, W11).
import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createI18n } from "@firstline/shared/i18n";
import { lineKey, parseWhatsNew, serializeSeen, whatsNewDocsUrl, type WhatsNew } from "@firstline/shared/whatsNew";
import fixtureJson from "../../../../packages/shared/src/whatsNew/fixture.json";
import { WhatsNewView } from "@/components/whatsNew/WhatsNewView";
import { MAX_SEEN_KEYS, readerFor, seenFromRequest, whatsNewDot, whatsNewPage } from "./view";

const fixture = parseWhatsNew(fixtureJson) as WhatsNew;
/** A test server on main: twelve commits after 1.1.0, so "Not released yet" is open too. */
const ON_MAIN = "1.1.0+12.abc1234";
const texts = (views: { lines: { text: string }[] }[]) => views.flatMap((v) => v.lines.map((l) => l.text));

describe("who reads which lines", () => {
  test("admins read as admins; anyone else as staff", () => {
    expect(readerFor(true)).toBe("admin");
    for (const v of [false, undefined, null]) expect(readerFor(v)).toBe("staff");
  });

  test("a server on main: Not released yet and 1.1.0 open, 1.0.0 folded; web and phone lines; never IT lines", () => {
    const staff = whatsNewPage(fixture, ON_MAIN, "staff", null);
    expect(staff.open.map((v) => v.release.version)).toEqual([null, "1.1.0"]);
    expect(staff.earlier.map((v) => v.release.version)).toEqual(["1.0.0"]);
    expect(texts(staff.open)).toEqual([
      "A What's new sheet once after an update.",
      "A What's new page in the side menu.",
      "Dates in notes keep their time zone.",
      "Profile shows the app's version and build.",
      'Staff screens say "clinician" where they said "doctor".',
    ]);
    expect(texts(staff.earlier)).toEqual([
      "Backup codes for two-step sign-in.",
      "Signing out ends your session on the server.",
    ]);
  });

  test("an admin also sees the lines for admins, which staff don't", () => {
    const staff = texts(whatsNewPage(fixture, ON_MAIN, "staff", null).open);
    const admin = texts(whatsNewPage(fixture, ON_MAIN, "admin", null).open);
    expect(admin.filter((t) => !staff.includes(t))).toEqual([
      "Admins see which lines are for admins (beta).",
      "Server Setup shows the server's version number.",
    ]);
    expect(staff.filter((t) => !admin.includes(t))).toEqual([]);
    for (const t of [...staff, ...admin]) expect(t).not.toMatch(/health check|encrypted/);
  });

  test("a server on a release shows that release open and no unreleased lines", () => {
    const page = whatsNewPage(fixture, "1.1.0", "staff", null);
    expect(page.open.map((v) => v.release.version)).toEqual(["1.1.0"]);
    expect(page.earlier.map((v) => v.release.version)).toEqual(["1.0.0"]);
  });
});

describe("New tags, the dot and the seen set", () => {
  test("never opened: every open line is new, the dot shows, and the open lines are stored", () => {
    const page = whatsNewPage(fixture, ON_MAIN, "staff", null);
    const open = texts(page.open).map(lineKey).sort();
    expect(page.newKeys).toEqual(open);
    expect(page.seen).toEqual(open);
    expect(page.save).toBe(true);
    expect(whatsNewDot(fixture, ON_MAIN, "staff", null)).toBe(true);
  });

  test("after the page stored its seen set: no tag, no dot, nothing to write", () => {
    const stored = serializeSeen(whatsNewPage(fixture, ON_MAIN, "staff", null).seen);
    const again = whatsNewPage(fixture, ON_MAIN, "staff", stored);
    expect(again.newKeys).toEqual([]);
    expect(again.save).toBe(false);
    expect(whatsNewDot(fixture, ON_MAIN, "staff", stored)).toBe(false);
  });

  test("one new line: only it is tagged, and keys that left the open releases drop out", () => {
    const all = whatsNewPage(fixture, ON_MAIN, "staff", null).seen;
    const fresh = lineKey("Dates in notes keep their time zone.");
    const stale = lineKey("A line from a release long gone.");
    const stored = serializeSeen([...all.filter((k) => k !== fresh), stale]);
    const page = whatsNewPage(fixture, ON_MAIN, "staff", stored);
    expect(page.newKeys).toEqual([fresh]);
    expect(page.seen).toEqual(all);
    expect(page.seen).not.toContain(stale);
    expect(page.save).toBe(true);
    expect(whatsNewDot(fixture, ON_MAIN, "staff", stored)).toBe(true);
  });

  test("a staff member made admin sees the dot again for the admin lines only", () => {
    const stored = serializeSeen(whatsNewPage(fixture, ON_MAIN, "staff", null).seen);
    expect(whatsNewDot(fixture, ON_MAIN, "admin", stored)).toBe(true);
    expect(whatsNewPage(fixture, ON_MAIN, "admin", stored).newKeys).toEqual(
      [lineKey("Admins see which lines are for admins (beta)."), lineKey("Server Setup shows the server's version number.")].sort(),
    );
  });

  test("lines of folded releases are never tagged", () => {
    const page = whatsNewPage(fixture, ON_MAIN, "staff", null);
    for (const t of texts(page.earlier)) expect(page.newKeys).not.toContain(lineKey(t));
  });

  test("a stored value that can't be read counts as nothing seen, never as a crash", () => {
    for (const broken of ["not json", "{}", "[1,2]"]) {
      expect(whatsNewDot(fixture, ON_MAIN, "staff", broken)).toBe(true);
    }
  });

  test("nothing listed for this person: no dot and nothing written", () => {
    const empty: WhatsNew = { about: "", language: "en", releases: [] };
    const page = whatsNewPage(empty, ON_MAIN, "staff", null);
    expect(page.open).toEqual([]);
    expect(page.save).toBe(false);
    expect(whatsNewDot(empty, ON_MAIN, "staff", null)).toBe(false);
  });
});

describe("whatsNewSeen as sent to the settings route", () => {
  test("null and lists of line keys are taken, stored sorted and once each", () => {
    expect(seenFromRequest(null)).toEqual({ ok: true, stored: null });
    expect(seenFromRequest([])).toEqual({ ok: true, stored: "[]" });
    expect(seenFromRequest(["0000ffff", "0123abcd", "0000ffff"])).toEqual({ ok: true, stored: '["0000ffff","0123abcd"]' });
  });

  test("anything else is refused", () => {
    const tooMany = Array.from({ length: MAX_SEEN_KEYS + 1 }, (_, i) => i.toString(16).padStart(8, "0"));
    for (const bad of [undefined, "0123abcd", '["0123abcd"]', {}, 3, true, [1], [null], ["ABCDEF12"], ["0123abc"], ["0123abcd", "x"], tooMany]) {
      expect(seenFromRequest(bad)).toEqual({ ok: false });
    }
  });
});

describe("the page", () => {
  const draw = (reader: "staff" | "admin", stored: unknown) =>
    renderToStaticMarkup(createElement(WhatsNewView, { page: whatsNewPage(fixture, ON_MAIN, reader, stored), i18n: createI18n("en") }));

  test("New on each unread open line, Beta instead of (beta), Web and Phone tags, folded earlier releases", () => {
    const html = draw("admin", null);
    expect(html.match(/>New</g)?.length).toBe(7);
    expect(html).toContain(">Not released yet<");
    expect(html).toContain(">Version 1.1.0<");
    expect(html).toContain("10 Nov 2026");
    expect(html).toContain("Admins see which lines are for admins.");
    expect(html).not.toContain("(beta)");
    expect(html.match(/>Beta</g)?.length).toBe(1);
    expect(html).toContain(">Web<");
    expect(html).toContain(">Phone<");
    expect(html).toContain("<details");
    expect(html).toContain(`href="${whatsNewDocsUrl()}"`);
    expect(html).toContain("The full changelog");
  });

  test("changelog lines are English and left to right, never translated", () => {
    const html = draw("staff", null);
    const lines = html.match(/<span dir="ltr" lang="en" translate="no"[^>]*>/g) ?? [];
    expect(lines.length).toBe(7); // five open lines and two folded
  });

  test("read before: no New tag", () => {
    const stored = serializeSeen(whatsNewPage(fixture, ON_MAIN, "staff", null).seen);
    expect(draw("staff", stored)).not.toContain(">New<");
  });
});
