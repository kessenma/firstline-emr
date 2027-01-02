// What's new rules (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W2 to W5, W11
// and the edge-case table).

import { describe, expect, test } from "bun:test";
import fixtureRaw from "./fixture.json";
import {
  forReader,
  groupLines,
  hasNewLines,
  isNewLine,
  launchPrompt,
  lineKey,
  linesFor,
  markSeen,
  parseSeen,
  parseWhatsNew,
  phoneReleases,
  serializeSeen,
  splitBeta,
  webReleases,
} from "./select";
import type { WhatsNew, WhatsNewLine } from "./types";

const data = parseWhatsNew(fixtureRaw) as WhatsNew;
const [unreleased, v110, v100] = data.releases;
const texts = (lines: readonly WhatsNewLine[]) => lines.map((l) => l.text);
const versions = (rs: { version: string | null; unreleased: boolean }[]) => rs.map((r) => (r.unreleased ? "unreleased" : r.version));

describe("parseWhatsNew", () => {
  test("reads the fixture", () => {
    expect(data.releases).toHaveLength(3);
    expect(unreleased.unreleased).toBe(true);
    expect(v110.phoneVersion).toBe("1.0.1");
  });

  test("not a What's new file: null", () => {
    expect(parseWhatsNew(null)).toBeNull();
    expect(parseWhatsNew({})).toBeNull();
    expect(parseWhatsNew({ releases: "x" })).toBeNull();
    expect(parseWhatsNew([])).toBeNull();
  });

  test("a line with an audience or platform this build doesn't know is dropped, not fatal", () => {
    const parsed = parseWhatsNew({
      releases: [
        {
          unreleased: true,
          lines: [
            { group: "added", audience: "patients", platforms: ["web"], text: "Unknown audience." },
            { group: "added", audience: "staff", platforms: ["watch"], text: "Unknown platform only." },
            { group: "added", audience: "staff", platforms: ["watch", "phone"], text: "Keeps phone." },
            { group: "added", audience: "staff", platforms: ["phone"], text: "  " },
            "not a line",
          ],
        },
        { version: null, unreleased: false, lines: [] },
      ],
    });
    expect(parsed?.releases).toHaveLength(1);
    expect(parsed?.releases[0].lines).toEqual([
      { group: "added", audience: "staff", platforms: ["phone"], text: "Keeps phone." },
    ]);
  });
});

describe("who sees which lines (W2)", () => {
  test("staff see staff lines only", () => {
    expect(texts(linesFor(unreleased, "staff", ["phone"]))).toEqual([
      "A What's new sheet once after an update.",
      "Dates in notes keep their time zone.",
    ]);
  });

  test("admins also see admin lines", () => {
    expect(texts(linesFor(unreleased, "admin", ["phone"]))).toContain("Admins see which lines are for admins (beta).");
  });

  test("IT lines never show in the apps' lists", () => {
    const all = linesFor(unreleased, "admin", ["web", "phone", "server"]);
    expect(all.some((l) => l.audience === "it")).toBe(false);
  });

  test("the web shows web and phone lines", () => {
    expect(texts(linesFor(unreleased, "staff", ["web", "phone"]))).toHaveLength(3);
  });

  test("a release with no lines for this reader is left out", () => {
    // 1.1.0's only web-only line is for admins.
    const views = forReader(data.releases, "staff", ["web"]);
    expect(views.map((v) => v.release.version)).toEqual([null, "1.1.0", "1.0.0"]);
    const adminOnly = forReader([{ ...v110, lines: v110.lines.filter((l) => l.audience === "admins") }], "staff", ["web"]);
    expect(adminOnly).toEqual([]);
  });
});

describe("which releases are open (W3)", () => {
  test("App Store build of 1.0.1: its release open, the older one folded, no unreleased", () => {
    const s = phoneReleases(data, "1.0.1", false);
    expect(versions(s.open)).toEqual(["1.1.0"]);
    expect(versions(s.earlier)).toEqual(["1.0.0"]);
  });

  test("TestFlight build of 1.0.1: unreleased on top", () => {
    expect(versions(phoneReleases(data, "1.0.1", true).open)).toEqual(["unreleased", "1.1.0"]);
  });

  test("a development build whose version no release names (1.0.141 today)", () => {
    expect(versions(phoneReleases(data, "1.0.141", true).open)).toEqual(["unreleased"]);
    expect(versions(phoneReleases(data, "1.0.141", true).earlier)).toEqual(["1.1.0", "1.0.0"]);
    expect(phoneReleases(data, "1.0.141", false).open).toEqual([]);
  });

  test("a server on its release tag", () => {
    const s = webReleases(data, "1.1.0");
    expect(versions(s.open)).toEqual(["1.1.0"]);
    expect(versions(s.earlier)).toEqual(["1.0.0"]);
  });

  test("a server twelve commits after its release (a test server on main)", () => {
    expect(versions(webReleases(data, "1.1.0+12.abc1234").open)).toEqual(["unreleased", "1.1.0"]);
  });

  test("a server older than the newest release", () => {
    const s = webReleases(data, "1.0.0");
    expect(versions(s.open)).toEqual(["1.0.0"]);
    expect(s.earlier).toEqual([]);
  });

  test("a release number the file doesn't name: unreleased, every release folded", () => {
    const s = webReleases(data, "2.0.0");
    expect(versions(s.open)).toEqual(["unreleased"]);
    expect(versions(s.earlier)).toEqual(["1.1.0", "1.0.0"]);
  });

  test("before any release, or unknown: unreleased only", () => {
    for (const v of ["0.0.0-abc1234", "0.0.0-unknown", null, undefined, "garbage"]) {
      expect(versions(webReleases(data, v).open)).toEqual(["unreleased"]);
    }
  });
});

describe("seen lines (W11)", () => {
  test("lineKey is 8 hex characters, stable, and ignores spacing", () => {
    const k = lineKey("Profile shows the app's version and build.");
    expect(k).toMatch(/^[0-9a-f]{8}$/);
    expect(lineKey("  Profile shows the app's   version and build. ")).toBe(k);
    expect(lineKey("Profile shows the app's version and build!")).not.toBe(k);
  });

  test("lineKey reads non-English text too", () => {
    expect(lineKey("التاريخ يحتفظ بالمنطقة الزمنية")).toMatch(/^[0-9a-f]{8}$/);
  });

  test("parseSeen: nothing stored is null, a broken value is [] (never a fresh install)", () => {
    expect(parseSeen(null)).toBeNull();
    expect(parseSeen(undefined)).toBeNull();
    expect(parseSeen("not json")).toEqual([]);
    expect(parseSeen('{"a":1}')).toEqual([]);
    expect(parseSeen('["0000000g", "deadbeef", "deadbeef", 3]')).toEqual(["deadbeef"]);
    expect(parseSeen(["cafebabe"])).toEqual(["cafebabe"]);
  });

  test("markSeen keeps only the keys of the lines given, so the set stays one release big", () => {
    const lines = linesFor(v110, "staff", ["phone"]);
    const seen = markSeen(lines);
    expect(seen).toHaveLength(lines.length);
    expect(parseSeen(serializeSeen(seen))).toEqual(seen);
  });

  test("New: nothing stored means every line is new", () => {
    const [line] = linesFor(v110, "staff", ["phone"]);
    expect(isNewLine(line, null)).toBe(true);
    expect(isNewLine(line, [lineKey(line.text)])).toBe(false);
  });

  test("a tester read the lines unreleased; the release stamps them 1.0.1: nothing new", () => {
    const tested = linesFor(unreleased, "staff", ["phone"]);
    const seen = markSeen(tested);
    const stamped = { ...unreleased, unreleased: false, version: "1.2.0", phoneVersion: "1.0.2" };
    expect(hasNewLines(linesFor(stamped, "staff", ["phone"]), seen)).toBe(false);
  });

  test("a typo fixed in a read line shows it as new once", () => {
    const [line] = linesFor(unreleased, "staff", ["phone"]);
    const seen = markSeen([line]);
    expect(isNewLine({ ...line, text: line.text.replace("sheet", "screen") }, seen)).toBe(true);
  });

  test("the same sentence in two releases counts as seen (accepted)", () => {
    const [line] = linesFor(v100, "staff", ["phone"]);
    expect(isNewLine({ ...line }, markSeen([line]))).toBe(false);
  });
});

describe("launchPrompt (W4)", () => {
  const openLines = (version: string, testBuild = false) =>
    forReader(phoneReleases(data, version, testBuild).open, "staff", ["phone"]).flatMap((v) => v.lines);

  test("an update from an older version shows once, then not again", () => {
    const seenBefore = markSeen(openLines("1.0.0"));
    const first = launchPrompt({ seen: seenBefore, openLines: openLines("1.0.1"), isFreshInstall: false, isDemo: false });
    expect(first.show).toBe(true);
    const again = launchPrompt({ seen: first.seen, openLines: openLines("1.0.1"), isFreshInstall: false, isDemo: false });
    expect(again.show).toBe(false);
  });

  test("the first release takes the phone from 1.0.141 to 1.0.0: no version order needed", () => {
    const fromDev = markSeen(openLines("1.0.141", false)); // App Store-like dev build: nothing open
    const r = launchPrompt({ seen: fromDev, openLines: openLines("1.0.0"), isFreshInstall: false, isDemo: false });
    expect(r.show).toBe(true);
  });

  test("a phone updated from a build without the feature (nothing stored, a server set) shows it", () => {
    expect(launchPrompt({ seen: null, openLines: openLines("1.0.1"), isFreshInstall: false, isDemo: false }).show).toBe(
      true,
    );
  });

  test("a fresh install marks the lines seen and shows nothing", () => {
    const r = launchPrompt({ seen: null, openLines: openLines("1.0.1"), isFreshInstall: true, isDemo: false });
    expect(r).toEqual({ show: false, seen: markSeen(openLines("1.0.1")) });
  });

  test("a stored value that can't be read is not a fresh install", () => {
    expect(
      launchPrompt({ seen: parseSeen("broken"), openLines: openLines("1.0.1"), isFreshInstall: true, isDemo: false }).show,
    ).toBe(true);
  });

  test("demo servers never show it", () => {
    expect(launchPrompt({ seen: null, openLines: openLines("1.0.1"), isFreshInstall: false, isDemo: true }).show).toBe(false);
  });

  test("a release with nothing for this reader on the phone: marked, quiet", () => {
    const r = launchPrompt({ seen: ["deadbeef"], openLines: [], isFreshInstall: false, isDemo: false });
    expect(r).toEqual({ show: false, seen: [] });
  });

  test("a new TestFlight build with new lines shows them once", () => {
    const seen = markSeen(openLines("1.0.1", true));
    const extra: WhatsNewLine = { group: "added", audience: "staff", platforms: ["phone"], text: "A new tested line." };
    const r = launchPrompt({ seen, openLines: [...openLines("1.0.1", true), extra], isFreshInstall: false, isDemo: false });
    expect(r.show).toBe(true);
    expect(launchPrompt({ seen: r.seen, openLines: [...openLines("1.0.1", true), extra], isFreshInstall: false, isDemo: false }).show).toBe(false);
  });

  test("the DEBUG row forces it", () => {
    const seen = markSeen(openLines("1.0.1"));
    expect(launchPrompt({ seen, openLines: openLines("1.0.1"), isFreshInstall: false, isDemo: true, forced: true }).show).toBe(
      true,
    );
  });
});

describe("showing the lines (W5)", () => {
  test("groups in the changelog's order", () => {
    expect(groupLines(unreleased.lines).map((g) => g.group)).toEqual(["added", "fixed"]);
  });

  test("a group this build doesn't know goes under other, last", () => {
    const lines: WhatsNewLine[] = [
      { group: "improved", audience: "staff", platforms: ["web"], text: "From a newer changelog." },
      { group: "fixed", audience: "staff", platforms: ["web"], text: "A fix." },
    ];
    expect(groupLines(lines).map((g) => [g.group, g.lines.length])).toEqual([
      ["fixed", 1],
      ["other", 1],
    ]);
  });

  test("(beta) becomes a tag", () => {
    expect(splitBeta("An open anesthesia case shows the assessment's key facts (beta).")).toEqual({
      text: "An open anesthesia case shows the assessment's key facts.",
      beta: true,
    });
    expect(splitBeta("Works (Beta)")).toEqual({ text: "Works", beta: true });
    expect(splitBeta("Beta testers get a badge.")).toEqual({ text: "Beta testers get a badge.", beta: false });
  });
});
