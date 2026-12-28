// Tests for scripts/release/changelog.ts: one case per rule in the plan's edge table
// (docs/features/versions-and-whats-new/plan.md, Edge cases, Phase 2) and per command.
// Run from the repository root: bun test scripts/release
import { afterAll, describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import {
  type CompatRow,
  checkChangelog,
  localDate,
  parseChangelog,
  render,
  stamp,
  toWhatsNew,
} from "./changelog";

const SCRIPT = resolve(import.meta.dir, "changelog.ts");
const REPO = resolve(import.meta.dir, "../..");
const R = "https://github.com/kessenma/firstline-emr";

const SAMPLE = `# Changelog

Notes for editors go here.

## [Unreleased]

### Fixed

- [staff] [phone] The keyboard no longer covers the note field.

## [1.1.0] - 2026-11-10

Phone 1.1.0 · data shape 2

### Changed

- [admins] [web] Backups list their size.
- [staff] [phone, web] Notes keep your draft when the app closes.

### Added

- [it] [server] A health check for the sync service.

### Upgrade notes

- Redeploy the sync service after the web app.

## [1.0.0] - 2026-10-20

Data shape 1

### Added

- [staff] [web] Patients can be found by record number.

[Unreleased]: ${R}/compare/v1.1.0...HEAD
[1.1.0]: ${R}/compare/v1.0.0...v1.1.0
[1.0.0]: ${R}/releases/tag/v1.0.0
`;

const COMPAT: CompatRow[] = [
  { dataShape: 2, firstServerVersion: "1.1.0", firstPhoneVersion: "1.1.0" },
  { dataShape: 1, firstServerVersion: "1.0.0", firstPhoneVersion: null },
];
const TODAY = "2026-12-01";

function check(text: string, extra: { compat?: CompatRow[]; tags?: string[]; today?: string } = {}) {
  return checkChangelog(text, { compat: COMPAT, today: TODAY, ...extra });
}

/** Line number (1-based) of the first line equal to `row` in `text`. */
function lineOf(text: string, row: string): number {
  const i = text.split("\n").indexOf(row);
  if (i === -1) throw new Error(`no line "${row}"`);
  return i + 1;
}

function swap(text: string, from: string, to: string): string {
  if (!text.includes(from)) throw new Error(`"${from}" not in the text`);
  return text.replace(from, to);
}

describe("check passes", () => {
  test("the sample", () => {
    expect(check(SAMPLE)).toEqual([]);
  });

  test("the real CHANGELOG.md, against the real compat.json", () => {
    const text = readFileSync(join(REPO, "CHANGELOG.md"), "utf8");
    const compat = JSON.parse(readFileSync(join(REPO, "packages/shared/src/version/compat.json"), "utf8")).rows;
    expect(checkChangelog(text, { compat })).toEqual([]);
  });

  test("a released section edited by hand for a typo", () => {
    expect(check(swap(SAMPLE, "Backups list their size.", "Backups list their sizes."))).toEqual([]);
  });

  test("HTML comments for editors are ignored, wherever they are", () => {
    const text = swap(SAMPLE, "### Fixed\n", "<!-- one line per change -->\n### Fixed\n<!--\n- not a line\n-->\n");
    expect(check(text)).toEqual([]);
  });

  test("an empty [Unreleased] between releases", () => {
    const text = swap(SAMPLE, "### Fixed\n\n- [staff] [phone] The keyboard no longer covers the note field.\n\n", "");
    expect(check(text)).toEqual([]);
  });

  test("the newest release may wait for its tag; older ones have theirs", () => {
    expect(check(SAMPLE, { tags: ["v1.0.0"] })).toEqual([]);
    expect(check(SAMPLE, { tags: ["v1.0.0", "v1.1.0", "v1.2.0-rc.1"] })).toEqual([]);
  });
});

// Each case breaks the sample one way; check must fail and name the line.
const BROKEN: { name: string; edit: (t: string) => string; line: number | null | ((t: string) => number); says: RegExp }[] = [
  { name: "no title", edit: (t) => swap(t, "# Changelog\n", "# Release notes\n"), line: 1, says: /starts with the title/ },
  {
    name: "no [Unreleased]",
    edit: (t) => swap(t, "## [Unreleased]\n\n### Fixed\n\n- [staff] [phone] The keyboard no longer covers the note field.\n\n", ""),
    line: null,
    says: /no "## \[Unreleased\]" section/,
  },
  {
    name: "two [Unreleased] sections",
    edit: (t) => swap(t, "## [1.0.0] - 2026-10-20", "## [Unreleased]\n\n### Added\n\n- [staff] [web] x\n\n## [1.0.0] - 2026-10-20"),
    line: (t) => t.split("\n").lastIndexOf("## [Unreleased]") + 1,
    says: /second \[Unreleased\]/,
  },
  {
    name: "[Unreleased] below a release",
    edit: (t) =>
      swap(
        swap(t, "## [Unreleased]\n\n### Fixed\n\n- [staff] [phone] The keyboard no longer covers the note field.\n\n", ""),
        "## [1.0.0] - 2026-10-20",
        "## [Unreleased]\n\n## [1.0.0] - 2026-10-20",
      ),
    line: (t) => lineOf(t, "## [Unreleased]"),
    says: /comes first/,
  },
  { name: "[Unreleased] with a date", edit: (t) => swap(t, "## [Unreleased]", "## [Unreleased] - 2026-12-01"), line: 5, says: /has no date/ },
  {
    name: "a release heading without its date",
    edit: (t) => swap(t, "## [1.0.0] - 2026-10-20", "## [1.0.0]"),
    line: (t) => lineOf(t, "## [1.0.0]"),
    says: /needs its date/,
  },
  {
    name: "a version that is not x.y.z",
    edit: (t) => swap(t, "## [1.0.0] - 2026-10-20", "## [1.0] - 2026-10-20"),
    line: (t) => lineOf(t, "## [1.0] - 2026-10-20"),
    says: /not a release number/,
  },
  {
    name: "a date that does not exist",
    edit: (t) => swap(t, "## [1.0.0] - 2026-10-20", "## [1.0.0] - 2027-02-30"),
    line: (t) => lineOf(t, "## [1.0.0] - 2027-02-30"),
    says: /not a date/,
  },
  { name: "some other heading", edit: (t) => swap(t, "## [Unreleased]", "## Next"), line: 5, says: /A section heading is/ },
  { name: "an unknown group", edit: (t) => swap(t, "### Fixed", "### Improvements"), line: 7, says: /Unknown group "Improvements"/ },
  {
    name: "a group twice in one section",
    edit: (t) => swap(t, "### Added\n\n- [it]", "### Changed\n\n- [it]"),
    line: (t) => t.split("\n").lastIndexOf("### Changed") + 1,
    says: /appears twice/,
  },
  { name: "an empty group", edit: (t) => swap(t, "### Fixed\n", "### Added\n\n### Fixed\n"), line: 7, says: /has no lines/ },
  {
    name: "a line without tags",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "- The keyboard"),
    line: 9,
    says: /who it is for and where/,
  },
  {
    name: "a line with only one tag",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "- [phone] The keyboard"),
    line: 9,
    says: /who it is for and where/,
  },
  {
    name: "an unknown audience",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "- [doctors] [phone] The keyboard"),
    line: 9,
    says: /Unknown audience "doctors"/,
  },
  {
    name: "two audiences",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "- [staff, admins] [phone] The keyboard"),
    line: 9,
    says: /One audience per line/,
  },
  {
    name: "an unknown place",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "- [staff] [android] The keyboard"),
    line: 9,
    says: /Unknown place "android"/,
  },
  {
    name: "a place named twice",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "- [staff] [phone, phone] The keyboard"),
    line: 9,
    says: /named twice/,
  },
  {
    name: "a line that continues on the next",
    edit: (t) => swap(t, "covers the note field.\n", "covers the note field\n  when it opens.\n"),
    line: 10,
    says: /One line per change/,
  },
  {
    name: "a list line with another bullet",
    edit: (t) => swap(t, "- [staff] [phone] The keyboard", "* [staff] [phone] The keyboard"),
    line: 9,
    says: /start with "- "/,
  },
  {
    name: "text outside a group",
    edit: (t) => swap(t, "### Fixed\n", "Some words.\n\n### Fixed\n"),
    line: 7,
    says: /outside a group/,
  },
  {
    name: "a deeper heading",
    edit: (t) => swap(t, "### Fixed\n", "### Fixed\n\n#### Phone\n"),
    line: 9,
    says: /no deeper headings/,
  },
  { name: "a second title", edit: (t) => swap(t, "### Fixed\n", "# Fixed\n"), line: 7, says: /Only the first line/ },
  {
    name: "a release without its data shape line",
    edit: (t) => swap(t, "Data shape 1\n\n", ""),
    line: (t) => lineOf(t, "## [1.0.0] - 2026-10-20"),
    says: /needs the line "Phone 1\.2\.0 · data shape 1"/,
  },
  {
    name: "a phone version that is not x.y.z",
    edit: (t) => swap(t, "Phone 1.1.0 · data shape 2", "Phone 1.1 · data shape 2"),
    line: (t) => lineOf(t, "Phone 1.1 · data shape 2"),
    says: /not a phone release number/,
  },
  {
    name: "data shape 0",
    edit: (t) => swap(t, "Data shape 1\n", "Data shape 0\n"),
    line: (t) => lineOf(t, "Data shape 0"),
    says: /not a data shape number/,
  },
  {
    name: "an upgrade note with tags",
    edit: (t) => swap(t, "- Redeploy the sync", "- [it] [server] Redeploy the sync"),
    line: (t) => lineOf(t, "- [it] [server] Redeploy the sync service after the web app."),
    says: /no tags/,
  },
  {
    name: "releases out of order",
    edit: (t) =>
      swap(
        swap(swap(t, "## [1.1.0] - 2026-11-10", "## [0.9.0] - 2026-11-10"), `[1.1.0]: ${R}/compare/v1.0.0...v1.1.0`, `[0.9.0]: ${R}/compare/v1.0.0...v0.9.0`),
        `compare/v1.1.0...HEAD`,
        "compare/v0.9.0...HEAD",
      ),
    line: (t) => lineOf(t, "## [1.0.0] - 2026-10-20"),
    says: /newest first/,
  },
  {
    name: "the same version twice",
    edit: (t) => swap(t, "## [1.1.0] - 2026-11-10", "## [1.0.0] - 2026-11-10"),
    line: (t) => t.split("\n").lastIndexOf("## [1.0.0] - 2026-10-20") + 1,
    says: /appears twice/,
  },
  {
    name: "a newer release dated before an older one",
    edit: (t) => swap(t, "## [1.1.0] - 2026-11-10", "## [1.1.0] - 2026-10-10"),
    line: (t) => lineOf(t, "## [1.0.0] - 2026-10-20"),
    says: /after the release above it/,
  },
  {
    name: "a date in the future",
    edit: (t) => swap(t, "## [1.1.0] - 2026-11-10", "## [1.1.0] - 2026-12-05"),
    line: (t) => lineOf(t, "## [1.1.0] - 2026-12-05"),
    says: /in the future/,
  },
  {
    name: "phone versions that go down",
    edit: (t) => swap(t, "Data shape 1\n", "Phone 1.2.0 · data shape 1\n"),
    line: (t) => lineOf(t, "## [1.0.0] - 2026-10-20"),
    says: /is not lower than phone 1\.1\.0/,
  },
  {
    name: "a data shape that goes down",
    edit: (t) => swap(t, "Data shape 1\n", "Data shape 3\n"),
    line: (t) => lineOf(t, "## [1.1.0] - 2026-11-10"),
    says: /lower than 3 in the older/,
  },
];

describe("check fails, naming the line", () => {
  for (const c of BROKEN)
    test(c.name, () => {
      const text = c.edit(SAMPLE);
      const problems = check(text);
      const hit = problems.find((p) => c.says.test(p.message));
      if (!hit) throw new Error(`expected ${c.says} in:\n${problems.map((p) => `${p.line}: ${p.message}`).join("\n")}`);
      const line = typeof c.line === "function" ? c.line(text) : c.line;
      expect(hit.line).toBe(line);
    });
});

describe("check: data shapes against compat.json", () => {
  test("a data shape with no row", () => {
    const p = check(SAMPLE, { compat: [COMPAT[1]] });
    expect(p.some((x) => /Data shape 2 in \[1\.1\.0\] has no row/.test(x.message))).toBe(true);
  });
  test("a stamped release whose versions are missing from the row", () => {
    const p = check(SAMPLE, { compat: [{ ...COMPAT[0], firstServerVersion: null }, COMPAT[1]] });
    expect(p.find((x) => /first server with data shape 2 is null, but here it is 1\.1\.0/.test(x.message))?.line).toBe(
      lineOf(SAMPLE, "## [1.1.0] - 2026-11-10"),
    );
    const q = check(SAMPLE, { compat: [{ ...COMPAT[0], firstPhoneVersion: null }, COMPAT[1]] });
    expect(q.some((x) => /first phone with data shape 2 is null, but here it is 1\.1\.0/.test(x.message))).toBe(true);
  });
  test("a row naming versions no section has", () => {
    const p = check(SAMPLE, { compat: [{ dataShape: 3, firstServerVersion: "2.0.0", firstPhoneVersion: "2.0.0" }, ...COMPAT] });
    expect(p.some((x) => /names server 2\.0\.0 for data shape 3/.test(x.message))).toBe(true);
    expect(p.some((x) => /names phone 2\.0\.0 for data shape 3/.test(x.message))).toBe(true);
  });
  test("without compat.json the shape rules that need it are skipped", () => {
    expect(checkChangelog(SAMPLE, { today: TODAY })).toEqual([]);
  });
});

describe("check: store limits", () => {
  test("a phone line longer than Google Play allows names its length and the limit", () => {
    const long = "x".repeat(499);
    const text = swap(SAMPLE, "The keyboard no longer covers the note field.", long);
    const hit = check(text).find((p) => /Google Play allows 500/.test(p.message));
    expect(hit?.line).toBe(9);
    expect(hit?.message).toContain("501 characters");
  });
  test("long lines for the web or for IT are not store notes", () => {
    const text = swap(SAMPLE, "A health check for the sync service.", "y".repeat(900));
    expect(check(text)).toEqual([]);
  });
  test("store notes over the App Store's 4000 characters", () => {
    const many = Array.from({ length: 12 }, (_, i) => `- [staff] [phone] ${String(i).padEnd(390, "z")}`).join("\n");
    const text = swap(SAMPLE, "- [staff] [phone] The keyboard no longer covers the note field.", many);
    const hit = check(text).find((p) => /App Store and TestFlight allow 4000/.test(p.message));
    expect(hit?.line).toBe(5);
  });
});

describe("check: the links at the bottom", () => {
  test("a missing link", () => {
    const text = swap(SAMPLE, `[1.0.0]: ${R}/releases/tag/v1.0.0\n`, "");
    expect(check(text).some((p) => p.line === null && /"\[1\.0\.0\]: .*releases\/tag\/v1\.0\.0" is missing/.test(p.message))).toBe(true);
  });
  test("a wrong link", () => {
    const text = swap(SAMPLE, `compare/v1.1.0...HEAD`, "compare/v1.0.0...HEAD");
    expect(check(text).find((p) => /link for \[Unreleased\] should be/.test(p.message))?.line).toBe(
      lineOf(text, `[Unreleased]: ${R}/compare/v1.0.0...HEAD`),
    );
  });
  test("a link left over from a removed section", () => {
    const text = SAMPLE + `[0.9.0]: ${R}/releases/tag/v0.9.0\n`;
    expect(check(text).some((p) => /\[0\.9\.0\] has no section/.test(p.message))).toBe(true);
  });
  test("a link defined twice", () => {
    const text = SAMPLE + `[1.0.0]: ${R}/releases/tag/v1.0.0\n`;
    expect(check(text).some((p) => /defined twice/.test(p.message))).toBe(true);
  });
  test("before the first release, [Unreleased] points at main", () => {
    const text = "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- [staff] [web] x\n\n" + `[Unreleased]: ${R}/commits/main\n`;
    expect(check(text, { compat: [{ dataShape: 1, firstServerVersion: null, firstPhoneVersion: null }] })).toEqual([]);
  });
});

describe("check --tags", () => {
  test("a release tag with no section", () => {
    expect(check(SAMPLE, { tags: ["v1.0.0", "v1.0.1"] }).some((p) => /tag v1\.0\.1 has no section/.test(p.message))).toBe(true);
  });
  test("an older release without its tag", () => {
    const hit = check(SAMPLE, { tags: [] }).find((p) => /has no tag v1\.0\.0/.test(p.message));
    expect(hit?.line).toBe(lineOf(SAMPLE, "## [1.0.0] - 2026-10-20"));
    expect(check(SAMPLE, { tags: [] }).some((p) => /v1\.1\.0/.test(p.message))).toBe(false);
  });
});

describe("build", () => {
  test("matches the hand-checked sample", () => {
    expect(toWhatsNew(SAMPLE)).toEqual({
      about: "Made from CHANGELOG.md by scripts/release/changelog.ts build. Not committed: never edit it.",
      language: "en",
      releases: [
        {
          version: null,
          date: null,
          phoneVersion: null,
          dataShape: null,
          unreleased: true,
          lines: [{ group: "fixed", audience: "staff", platforms: ["phone"], text: "The keyboard no longer covers the note field." }],
          upgradeNotes: [],
        },
        {
          version: "1.1.0",
          date: "2026-11-10",
          phoneVersion: "1.1.0",
          dataShape: 2,
          unreleased: false,
          lines: [
            { group: "added", audience: "it", platforms: ["server"], text: "A health check for the sync service." },
            { group: "changed", audience: "admins", platforms: ["web"], text: "Backups list their size." },
            { group: "changed", audience: "staff", platforms: ["phone", "web"], text: "Notes keep your draft when the app closes." },
          ],
          upgradeNotes: ["Redeploy the sync service after the web app."],
        },
        {
          version: "1.0.0",
          date: "2026-10-20",
          phoneVersion: null,
          dataShape: 1,
          unreleased: false,
          lines: [{ group: "added", audience: "staff", platforms: ["web"], text: "Patients can be found by record number." }],
          upgradeNotes: [],
        },
      ],
    });
  });

  test("refuses a file it can't read, with the line", () => {
    expect(() => toWhatsNew(swap(SAMPLE, "### Fixed", "### Improvements"))).toThrow(/CHANGELOG\.md:7: Unknown group/);
  });

  test("does not stop on the release rules that only check enforces", () => {
    // A date in the future or a missing link must not break an app build: check reports them.
    const text = swap(swap(SAMPLE, "2026-11-10", "2099-02-10"), `[1.0.0]: ${R}/releases/tag/v1.0.0\n`, "");
    expect(toWhatsNew(text).releases).toHaveLength(3);
  });
});

describe("render", () => {
  test("store notes keep the phone lines for staff and admins, without tags", () => {
    expect(render(SAMPLE, "1.1.0", "appstore")).toBe("- Notes keep your draft when the app closes.");
    expect(render(SAMPLE, "unreleased", "testflight")).toBe("- The keyboard no longer covers the note field.");
    expect(render(SAMPLE, "v1.1.0", "play")).toBe("- Notes keep your draft when the app closes.");
  });

  test("store notes leave out lines for IT and lines for the web only", () => {
    const text = swap(
      SAMPLE,
      "- [staff] [phone] The keyboard no longer covers the note field.",
      "- [it] [phone, server] Phones need the new sync address.\n- [staff] [web] A web change.\n- [admins] [phone] An admin change.",
    );
    expect(render(text, "unreleased", "appstore")).toBe("- An admin change.");
  });

  test("a section with no phone lines renders empty store notes", () => {
    expect(render(SAMPLE, "1.0.0", "appstore")).toBe("");
  });

  test("store notes over the limit are refused with the length", () => {
    const text = swap(SAMPLE, "- [staff] [phone] The keyboard no longer covers the note field.", `- [staff] [phone] ${"a".repeat(300)}\n- [admins] [phone] ${"b".repeat(300)}`);
    expect(() => render(text, "unreleased", "play")).toThrow(/notes for play are 605 characters; the limit is 500/);
    expect(render(text, "unreleased", "appstore").length).toBe(605);
  });

  test("github is the whole section with its tags, groups in order", () => {
    expect(render(SAMPLE, "1.1.0", "github")).toBe(
      [
        "Phone 1.1.0 · data shape 2",
        "",
        "### Added",
        "",
        "- [it] [server] A health check for the sync service.",
        "",
        "### Changed",
        "",
        "- [admins] [web] Backups list their size.",
        "- [staff] [phone, web] Notes keep your draft when the app closes.",
        "",
        "### Upgrade notes",
        "",
        "- Redeploy the sync service after the web app.",
      ].join("\n"),
    );
  });

  test("docs shows who and where as words", () => {
    const out = render(SAMPLE, "1.1.0", "docs");
    expect(out).toContain("- A health check for the sync service. *(IT · server)*");
    expect(out).toContain("### Upgrade notes (for IT)");
  });

  test("an unknown section", () => {
    expect(() => render(SAMPLE, "3.0.0", "github")).toThrow(/No section \[3\.0\.0\]/);
  });
});

describe("stamp", () => {
  const base = { date: "2026-12-01", dataShape: 2 };

  test("turns [Unreleased] into the release, with a new empty [Unreleased] and new links", () => {
    const out = stamp(SAMPLE, { ...base, version: "1.1.1" });
    expect(out.startsWith("# Changelog\n\nNotes for editors go here.\n\n## [Unreleased]\n\n## [1.1.1] - 2026-12-01\n\nData shape 2\n\n### Fixed\n")).toBe(true);
    expect(out.endsWith(
      [
        `[Unreleased]: ${R}/compare/v1.1.1...HEAD`,
        `[1.1.1]: ${R}/compare/v1.1.0...v1.1.1`,
        `[1.1.0]: ${R}/compare/v1.0.0...v1.1.0`,
        `[1.0.0]: ${R}/releases/tag/v1.0.0`,
        "",
      ].join("\n"),
    )).toBe(true);
    expect(checkChangelog(out, { compat: COMPAT, today: base.date })).toEqual([]);
  });

  test("names the phone release that goes with it", () => {
    const out = stamp(SAMPLE, { ...base, version: "1.2.0", phone: "1.2.0" });
    expect(out).toContain("## [1.2.0] - 2026-12-01\n\nPhone 1.2.0 · data shape 2\n");
  });

  test("the first release, from a file like today's", () => {
    const first = "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- [staff] [web] x\n\n" + `[Unreleased]: ${R}/commits/main\n`;
    const out = stamp(first, { ...base, dataShape: 1, version: "1.0.0", phone: "1.0.0" });
    expect(out).toBe(
      `# Changelog\n\n## [Unreleased]\n\n## [1.0.0] - 2026-12-01\n\nPhone 1.0.0 · data shape 1\n\n### Added\n\n- [staff] [web] x\n\n` +
        `[Unreleased]: ${R}/compare/v1.0.0...HEAD\n[1.0.0]: ${R}/releases/tag/v1.0.0\n`,
    );
    const compat = [{ dataShape: 1, firstServerVersion: "1.0.0", firstPhoneVersion: "1.0.0" }];
    expect(checkChangelog(out, { compat, today: base.date })).toEqual([]);
  });

  test("refuses an empty [Unreleased] unless it is a fixes-only release", () => {
    const empty = stamp(SAMPLE, { ...base, version: "1.1.1" });
    expect(() => stamp(empty, { ...base, version: "1.1.2" })).toThrow(/Nothing is listed under \[Unreleased\].*--fixes-only/);
    const out = stamp(empty, { ...base, version: "1.1.2", fixesOnly: true });
    expect(out).toContain("## [Unreleased]\n\n## [1.1.2] - 2026-12-01\n\nData shape 2\n\n## [1.1.1] - 2026-12-01");
    expect(checkChangelog(out, { compat: COMPAT, today: base.date })).toEqual([]);
  });

  test("a fixes-only release must be a patch release after an earlier one", () => {
    expect(() => stamp(SAMPLE, { ...base, version: "1.2.0", fixesOnly: true })).toThrow(/patch release/);
    const first = "# Changelog\n\n## [Unreleased]\n\n" + `[Unreleased]: ${R}/commits/main\n`;
    expect(() => stamp(first, { ...base, version: "1.0.0", fixesOnly: true })).toThrow(/patch release.*none yet/);
  });

  test("refuses a version that is not higher, or not a version", () => {
    expect(() => stamp(SAMPLE, { ...base, version: "1.1.0" })).toThrow(/not higher than the newest release, 1\.1\.0/);
    expect(() => stamp(SAMPLE, { ...base, version: "1.0.9" })).toThrow(/not higher/);
    expect(() => stamp(SAMPLE, { ...base, version: "v1.2.0" })).toThrow(/not a release number/);
    expect(() => stamp(SAMPLE, { ...base, version: "1.2" })).toThrow(/not a release number/);
  });

  test("refuses a phone version that is not higher than an earlier one", () => {
    expect(() => stamp(SAMPLE, { ...base, version: "1.2.0", phone: "1.1.0" })).toThrow(/Phone 1\.1\.0 is not higher/);
    expect(() => stamp(SAMPLE, { ...base, version: "1.2.0", phone: "2" })).toThrow(/not a phone release number/);
  });

  test("refuses a file that doesn't read", () => {
    expect(() => stamp(swap(SAMPLE, "### Fixed", "### Bugs"), { ...base, version: "1.2.0" })).toThrow(/Unknown group/);
  });
});

describe("parse", () => {
  test("keeps the line numbers of every line", () => {
    const p = parseChangelog(SAMPLE);
    expect(p.sections.map((s) => [s.version, s.line])).toEqual([
      [null, 5],
      ["1.1.0", 11],
      ["1.0.0", 28],
    ]);
    expect(p.sections[1].lines.map((l) => l.line)).toEqual([17, 18, 22]);
  });

  test("reads Windows line ends", () => {
    expect(check(SAMPLE.replace(/\n/g, "\r\n"))).toEqual([]);
  });
});

// ── The command line, in throwaway folders laid out like the repository ──────────────────────

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

function fakeRepo(changelog: string, compat: CompatRow[] = COMPAT, dataShape = 2): string {
  const dir = mkdtempSync(join(tmpdir(), "changelog-test-"));
  dirs.push(dir);
  writeFileSync(join(dir, "CHANGELOG.md"), changelog);
  mkdirSync(join(dir, "packages/shared/src/user"), { recursive: true });
  writeFileSync(join(dir, "packages/shared/src/user/dataShape.ts"), `export const DATA_SHAPE = ${dataShape};\n`);
  mkdirSync(join(dir, "packages/shared/src/version"), { recursive: true });
  writeFileSync(join(dir, "packages/shared/src/version/compat.json"), JSON.stringify({ about: "test", rows: compat }, null, 2) + "\n");
  mkdirSync(join(dir, "apps/web"), { recursive: true });
  writeFileSync(join(dir, "apps/web/package.json"), '{\n  "name": "web",\n  "version": "1.0",\n  "private": true\n}\n');
  return dir;
}

function cli(args: string[], runtime: string = process.execPath) {
  const r = spawnSync(runtime, [SCRIPT, ...args], {
    encoding: "utf8",
    env: { ...process.env, NODE_OPTIONS: "--disable-warning=ExperimentalWarning --disable-warning=MODULE_TYPELESS_PACKAGE_JSON" },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

/** Node 22.18 or later runs the script too (the docs image has no Bun). */
function nodeBinary(): string | null {
  const r = spawnSync("node", ["-p", "process.versions.node"], { encoding: "utf8" });
  if (r.status !== 0) return null;
  const [a, b] = r.stdout.trim().split(".").map(Number);
  return a > 22 || (a === 22 && b >= 18) ? "node" : null;
}

describe("command line", () => {
  test("check on this repository passes", () => {
    const r = cli(["check"]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    expect(r.out).toMatch(/CHANGELOG\.md is fine/);
  });

  test("check lists each problem with its line and exits 1", () => {
    const dir = fakeRepo(swap(swap(SAMPLE, "### Fixed", "### Bugs"), "- [staff] [web] Patients", "- Patients"));
    const r = cli(["check", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("CHANGELOG.md:7: Unknown group");
    expect(r.err).toContain(`CHANGELOG.md:${lineOf(SAMPLE, "- [staff] [web] Patients can be found by record number.")}: Start the line`);
  });

  test("check --tags reads the repository's tags", () => {
    const dir = fakeRepo(SAMPLE);
    const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" };
    const git = (...a: string[]) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.org", ...a], { cwd: dir, env });
    git("init", "-q");
    git("add", ".");
    git("commit", "-q", "-m", "x");
    git("tag", "v1.0.0");
    expect(cli(["check", "--tags", "--root", dir]).code).toBe(0);
    git("tag", "v0.9.0");
    const r = cli(["check", "--tags", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("The tag v0.9.0 has no section");
  });

  test("build writes the generated file where the apps read it", () => {
    const dir = fakeRepo(SAMPLE);
    const r = cli(["build", "--root", dir]);
    expect(r.code).toBe(0);
    const file = join(dir, "packages/shared/src/whatsNew/whats-new.generated.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(toWhatsNew(SAMPLE))));
    expect(readFileSync(file, "utf8").endsWith("}\n")).toBe(true);
  });

  test("build fails loudly without CHANGELOG.md, and writes nothing", () => {
    const dir = fakeRepo(SAMPLE);
    rmSync(join(dir, "CHANGELOG.md"));
    const r = cli(["build", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/CHANGELOG\.md is missing/);
    expect(existsSync(join(dir, "packages/shared/src/whatsNew/whats-new.generated.json"))).toBe(false);
  });

  test("build fails on a file it can't read", () => {
    const dir = fakeRepo(swap(SAMPLE, "- [staff] [phone] The keyboard", "- The keyboard"));
    const r = cli(["build", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toContain("CHANGELOG.md:9:");
  });

  test("render prints one section for a place", () => {
    const dir = fakeRepo(SAMPLE);
    const r = cli(["render", "1.1.0", "--for", "appstore", "--root", dir]);
    expect(r.code).toBe(0);
    expect(r.out).toBe("- Notes keep your draft when the app closes.\n");
    expect(cli(["render", "1.1.0", "--for", "fax", "--root", dir]).code).toBe(2);
  });

  test("stamp writes CHANGELOG.md, the web version and the empty versions in compat.json", () => {
    const first = "# Changelog\n\n## [Unreleased]\n\n### Added\n\n- [staff] [phone] x\n\n" + `[Unreleased]: ${R}/commits/main\n`;
    const dir = fakeRepo(first, [{ dataShape: 1, firstServerVersion: null, firstPhoneVersion: null }], 1);
    const r = cli(["stamp", "1.0.0", "--phone", "1.0.0", "--root", dir]);
    expect(r.err).toBe("");
    expect(r.code).toBe(0);
    const today = localDate();
    expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toContain(`## [1.0.0] - ${today}\n\nPhone 1.0.0 · data shape 1\n`);
    expect(JSON.parse(readFileSync(join(dir, "apps/web/package.json"), "utf8")).version).toBe("1.0.0");
    const compat = JSON.parse(readFileSync(join(dir, "packages/shared/src/version/compat.json"), "utf8"));
    expect(compat.rows[0]).toEqual({ dataShape: 1, firstServerVersion: "1.0.0", firstPhoneVersion: "1.0.0" });
    expect(cli(["check", "--root", dir]).code).toBe(0);
  });

  test("stamp refuses when compat.json's top row is not DATA_SHAPE, and changes nothing", () => {
    const dir = fakeRepo(SAMPLE, COMPAT, 3);
    const r = cli(["stamp", "1.2.0", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/top row is not data shape 3/);
    expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toBe(SAMPLE);
  });

  test("stamp refuses an empty [Unreleased] on the command line too", () => {
    const empty = "# Changelog\n\n## [Unreleased]\n\n" + `[Unreleased]: ${R}/commits/main\n`;
    const dir = fakeRepo(empty, [{ dataShape: 1, firstServerVersion: null, firstPhoneVersion: null }], 1);
    const r = cli(["stamp", "1.0.0", "--root", dir]);
    expect(r.code).toBe(1);
    expect(r.err).toMatch(/Nothing is listed/);
    expect(readFileSync(join(dir, "CHANGELOG.md"), "utf8")).toBe(empty);
  });

  test("usage errors exit 2", () => {
    expect(cli([]).code).toBe(2);
    expect(cli(["publish"]).code).toBe(2);
    expect(cli(["check", "--loud"]).code).toBe(2);
    expect(cli(["stamp"]).code).toBe(2);
  });

  const node = nodeBinary();
  test.skipIf(!node)("Node runs check and build the same way", () => {
    expect(cli(["check"], node as string).code).toBe(0);
    const dir = fakeRepo(SAMPLE);
    const r = cli(["build", "--root", dir], node as string);
    expect(r.code).toBe(0);
    const file = join(dir, "packages/shared/src/whatsNew/whats-new.generated.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual(JSON.parse(JSON.stringify(toWhatsNew(SAMPLE))));
  });
});
