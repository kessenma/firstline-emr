// Docs: https://docs.firstline.care/developers/contributing/
// scripts/release/changelog.ts — reads CHANGELOG.md for the release steps and the app builds
// (docs/features/versions-and-whats-new/plan.md, D7 and D8). One parser serves every command:
//
//   bun scripts/release/changelog.ts check [--tags]
//       The file follows the rules below; with --tags, every release tag has a section and every
//       section but the newest has its tag. Exit 1 lists each problem with its line number.
//   bun scripts/release/changelog.ts build [--out <file>]
//       Writes packages/shared/src/whatsNew/whats-new.generated.json (not committed) for the
//       phone, the web app and the docs. Fails when the file can't be read as a changelog.
//   bun scripts/release/changelog.ts render <version|unreleased> --for <place>
//       One section as text: testflight, appstore, play (phone lines for staff and admins, no
//       tags, within the store's limit), github (the whole section), docs (Markdown).
//   bun scripts/release/changelog.ts stamp <version> [--phone <version>] [--fixes-only]
//       Turns [Unreleased] into the release with today's date and its "Phone … · data shape …"
//       line, puts a new empty [Unreleased] on top, rewrites the links at the bottom, sets the
//       version in apps/web/package.json and fills the empty versions of compat.json's top row.
//
// Every command takes --root <dir> (default: this repository). Plain TypeScript with only
// Node's built-in modules, so it runs on Bun and on Node 22.18 or later: the docs image builds
// with Node and has no Bun.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const AUDIENCES = ["staff", "admins", "it"] as const;
export const PLATFORMS = ["web", "phone", "server"] as const;
export type Audience = (typeof AUDIENCES)[number];
export type Platform = (typeof PLATFORMS)[number];

/** Keep a Changelog's groups plus Firstline's "Upgrade notes", in the order they are shown. */
export const GROUPS = [
  { title: "Added", key: "added" },
  { title: "Changed", key: "changed" },
  { title: "Deprecated", key: "deprecated" },
  { title: "Removed", key: "removed" },
  { title: "Fixed", key: "fixed" },
  { title: "Security", key: "security" },
  { title: "Upgrade notes", key: "upgradeNotes" },
] as const;
export type GroupKey = (typeof GROUPS)[number]["key"];
export type LineGroup = Exclude<GroupKey, "upgradeNotes">;

export const REPO_URL = "https://github.com/kessenma/firstline-emr";

/** Characters a store accepts for one release's notes. */
export const STORE_LIMITS = { testflight: 4000, appstore: 4000, play: 500 } as const;
export type StoreTarget = keyof typeof STORE_LIMITS;
export const RENDER_TARGETS = ["testflight", "appstore", "play", "github", "docs"] as const;
export type RenderTarget = (typeof RENDER_TARGETS)[number];

/** Where the generated file goes, from the repository root. */
export const GENERATED_PATH = "packages/shared/src/whatsNew/whats-new.generated.json";

export interface Problem {
  /** 1-based line in CHANGELOG.md, or null for the file as a whole. */
  line: number | null;
  message: string;
}

export interface ChangeLine {
  group: LineGroup;
  audience: Audience;
  platforms: Platform[];
  text: string;
  line: number;
}

export interface Section {
  unreleased: boolean;
  version: string | null;
  date: string | null;
  phoneVersion: string | null;
  dataShape: number | null;
  line: number;
  groups: { key: GroupKey; title: string; line: number; count: number }[];
  lines: ChangeLine[];
  upgradeNotes: { text: string; line: number }[];
}

export interface Parsed {
  sections: Section[];
  /** Link definitions at the bottom ("[1.2.0]: https://…"), by label. */
  links: Map<string, { url: string; line: number }>;
  problems: Problem[];
}

const RELEASE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SHAPE_LINE = /^(?:Phone (\S+) · data shape (\S+)|Data shape (\S+))$/;
const LINK_DEF = /^\[([^\]]+)\]:\s*(\S+)\s*$/;
const TAGGED = /^- \[([^\]]*)\] \[([^\]]*)\]\s+(\S.*)$/;

export function isRelease(v: string): boolean {
  return RELEASE.test(v);
}

/** Negative when a < b, for "x.y.z" release numbers. */
export function compareRelease(a: string, b: string): number {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (pa[i] !== pb[i]) return pa[i] - pb[i];
  return 0;
}

export function isRealDate(v: string): boolean {
  const m = DATE.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

/** Today in the local time zone, as YYYY-MM-DD. */
export function localDate(now: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const TAG_HELP = 'Start the line with who it is for and where: "- [staff] [phone, web] What changed."';

/**
 * Reads CHANGELOG.md. The problems it returns are the ones that make the file unreadable as a
 * changelog: `build` refuses them, and `check` reports them with the rest.
 */
export function parseChangelog(text: string): Parsed {
  const problems: Problem[] = [];
  const add = (line: number | null, message: string) => problems.push({ line, message });
  // HTML comments are notes for editors: blank them out, keeping the line numbers.
  const clean = text.replace(/\r\n?/g, "\n").replace(/<!--[\s\S]*?-->/g, (c) => c.replace(/[^\n]/g, ""));
  const rows = clean.split("\n");
  const sections: Section[] = [];
  const links = new Map<string, { url: string; line: number }>();

  if (rows[0]?.trim() !== "# Changelog") add(1, 'The file starts with the title "# Changelog".');

  let section: Section | null = null;
  let broken = false; // inside a section whose heading could not be read
  let group: Section["groups"][number] | null = null;

  const closeSection = () => {
    if (!section) return;
    if (!section.unreleased && section.dataShape === null && section.version !== null)
      add(
        section.line,
        `[${section.version}] needs the line "Phone 1.2.0 · data shape 1" (or "Data shape 1") right under its heading.`,
      );
    for (const g of section.groups) if (g.count === 0) add(g.line, `The group "${g.title}" has no lines.`);
  };

  for (let i = 1; i < rows.length; i++) {
    const n = i + 1;
    const row = rows[i].trimEnd();
    if (row.trim() === "") continue;

    const link = LINK_DEF.exec(row);
    if (link) {
      if (links.has(link[1])) add(n, `The link [${link[1]}] is defined twice.`);
      else links.set(link[1], { url: link[2], line: n });
      continue;
    }

    if (/^#\s/.test(row)) {
      add(n, 'Only the first line is a "# " title. Sections are "## ", groups "### ".');
      continue;
    }

    if (/^##\s/.test(row)) {
      closeSection();
      group = null;
      broken = false;
      const heading = row.slice(2).trim();
      let unreleased = false;
      let version: string | null = null;
      let date: string | null = null;
      const m = /^\[([^\]]*)\](?:\s+-\s+(\S+))?$/.exec(heading);
      if (m && m[1] === "Unreleased" && m[2] === undefined) unreleased = true;
      else if (m && m[1] === "Unreleased") add(n, "[Unreleased] has no date: the release step adds it.");
      else if (m && m[2] !== undefined) {
        if (!isRelease(m[1])) add(n, `"${m[1]}" is not a release number like 1.2.0.`);
        else version = m[1];
        if (!isRealDate(m[2])) add(n, `"${m[2]}" is not a date like 2027-01-20.`);
        else date = m[2];
      } else if (m && isRelease(m[1])) {
        add(n, `[${m[1]}] needs its date: "## [${m[1]}] - 2027-01-20".`);
        version = m[1];
      } else add(n, 'A section heading is "## [Unreleased]" or "## [1.2.0] - 2027-01-20".');
      if (!unreleased && version === null) {
        broken = true;
        section = null;
        continue;
      }
      section = {
        unreleased,
        version,
        date,
        phoneVersion: null,
        dataShape: null,
        line: n,
        groups: [],
        lines: [],
        upgradeNotes: [],
      };
      sections.push(section);
      continue;
    }

    if (broken) continue;
    if (!section) continue; // the introduction above the first section is free text

    if (/^###\s/.test(row)) {
      const title = row.slice(3).trim();
      const known = GROUPS.find((g) => g.title === title);
      if (!known) {
        add(n, `Unknown group "${title}". Use one of: ${GROUPS.map((g) => g.title).join(", ")}.`);
        group = null;
        broken = true; // skip its lines rather than report each one
        continue;
      }
      if (section.groups.some((g) => g.key === known.key)) add(n, `The group "${title}" appears twice in this section.`);
      group = { key: known.key, title, line: n, count: 0 };
      section.groups.push(group);
      continue;
    }
    if (/^#{4,}\s/.test(row)) {
      add(n, 'Only "## " sections and "### " groups: one line per change, no deeper headings.');
      continue;
    }

    if (!section.unreleased && section.dataShape === null && !group) {
      const shape = SHAPE_LINE.exec(row.trim());
      if (shape) {
        const phone = shape[1] ?? null;
        const value = shape[2] ?? shape[3];
        if (phone !== null && !isRelease(phone)) add(n, `"${phone}" is not a phone release number like 1.2.0.`);
        if (!/^[1-9]\d*$/.test(value)) add(n, `"${value}" is not a data shape number (1, 2, …).`);
        section.phoneVersion = phone !== null && isRelease(phone) ? phone : null;
        section.dataShape = /^[1-9]\d*$/.test(value) ? Number(value) : 0;
        continue;
      }
    }

    if (!group) {
      add(n, 'This line sits outside a group: put it under "### Added" or another group.');
      continue;
    }
    if (/^[*+]\s/.test(row)) {
      add(n, 'List lines start with "- ".');
      continue;
    }
    if (!row.startsWith("- ")) {
      add(n, "One line per change: this line continues the one above or isn't a list line.");
      continue;
    }
    group.count++;

    if (group.key === "upgradeNotes") {
      const body = row.slice(2).trim();
      if (/^\[[^\]]*\]/.test(body)) add(n, "Upgrade notes are for IT and have no tags: write the step as it is.");
      else if (!body) add(n, "This upgrade note is empty.");
      else section.upgradeNotes.push({ text: body, line: n });
      continue;
    }

    const tagged = TAGGED.exec(row);
    if (!tagged) {
      add(n, TAG_HELP);
      continue;
    }
    const audience = tagged[1].trim();
    const platforms = tagged[2].split(",").map((p) => p.trim());
    let ok = true;
    if (audience.includes(",")) {
      add(n, `One audience per line, not "${audience}": use staff, admins or it (admins are staff too).`);
      ok = false;
    } else if (!(AUDIENCES as readonly string[]).includes(audience)) {
      add(n, `Unknown audience "${audience}": use staff, admins or it.`);
      ok = false;
    }
    for (const p of platforms)
      if (!(PLATFORMS as readonly string[]).includes(p)) {
        add(n, `Unknown place "${p}": use web, phone or server, separated by commas.`);
        ok = false;
      }
    if (new Set(platforms).size !== platforms.length) {
      add(n, "A place is named twice in this line.");
      ok = false;
    }
    if (ok)
      section.lines.push({
        group: group.key,
        audience: audience as Audience,
        platforms: platforms as Platform[],
        text: tagged[3].trim(),
        line: n,
      });
  }
  closeSection();

  const unreleased = sections.filter((s) => s.unreleased);
  if (unreleased.length === 0) add(null, 'There is no "## [Unreleased]" section: it comes first, before every release.');
  if (unreleased.length > 1) for (const s of unreleased.slice(1)) add(s.line, "A second [Unreleased] section: keep one, on top.");
  if (unreleased.length > 0 && sections[0] !== unreleased[0])
    add(unreleased[0].line, "[Unreleased] comes first, above every release.");

  return { sections, links, problems };
}

export function releases(parsed: Parsed): Section[] {
  return parsed.sections.filter((s) => !s.unreleased && s.version !== null);
}

/** The link lines the bottom of the file must have for these sections. */
export function expectedLinks(parsed: Parsed, repoUrl: string = REPO_URL): Map<string, string> {
  const out = new Map<string, string>();
  const versions = releases(parsed).map((s) => s.version as string);
  out.set("Unreleased", versions.length ? `${repoUrl}/compare/v${versions[0]}...HEAD` : `${repoUrl}/commits/main`);
  versions.forEach((v, i) => {
    const older = versions[i + 1];
    out.set(v, older ? `${repoUrl}/compare/v${older}...v${v}` : `${repoUrl}/releases/tag/v${v}`);
  });
  return out;
}

export interface CompatRow {
  dataShape: number;
  firstServerVersion: string | null;
  firstPhoneVersion: string | null;
}

export interface CheckOptions {
  /** compat.json's rows; the data shape rules are skipped without them. */
  compat?: CompatRow[];
  /** Release tags in the repository ("v1.2.0"); the tag rules are skipped without them. */
  tags?: string[];
  today?: string;
  repoUrl?: string;
}

/** Everything `check` reports: the parser's problems plus the release rules. */
export function checkChangelog(text: string, options: CheckOptions = {}): Problem[] {
  const parsed = parseChangelog(text);
  const problems = [...parsed.problems];
  const add = (line: number | null, message: string) => problems.push({ line, message });
  const rel = releases(parsed);
  const today = options.today ?? localDate();

  // Versions and dates, newest first.
  const seen = new Set<string>();
  rel.forEach((s, i) => {
    const v = s.version as string;
    if (seen.has(v)) add(s.line, `[${v}] appears twice.`);
    seen.add(v);
    const newer = rel[i - 1];
    if (newer && compareRelease(newer.version as string, v) <= 0)
      add(s.line, `[${v}] sits below [${newer.version}]: releases go newest first, each number higher than the one below.`);
    if (newer && newer.date && s.date && newer.date < s.date)
      add(s.line, `[${v}] is dated ${s.date}, after the release above it (${newer.date}).`);
    if (s.date && s.date > addDays(today, 1)) add(s.line, `[${v}] is dated ${s.date}, which is in the future.`);
  });

  // Phone versions grow with the releases that name one.
  const withPhone = rel.filter((s) => s.phoneVersion);
  withPhone.forEach((s, i) => {
    const newer = withPhone[i - 1];
    if (newer && compareRelease(newer.phoneVersion as string, s.phoneVersion as string) <= 0)
      add(s.line, `Phone ${s.phoneVersion} in [${s.version}] is not lower than phone ${newer.phoneVersion} in [${newer.version}].`);
  });

  // Data shapes against compat.json.
  rel.forEach((s, i) => {
    const newer = rel[i - 1];
    if (newer && newer.dataShape && s.dataShape && newer.dataShape < s.dataShape)
      add(newer.line, `[${newer.version}] has data shape ${newer.dataShape}, lower than ${s.dataShape} in the older [${s.version}].`);
  });
  if (options.compat) {
    const rows = options.compat;
    for (const s of rel)
      if (s.dataShape && !rows.some((r) => r.dataShape === s.dataShape))
        add(s.line, `Data shape ${s.dataShape} in [${s.version}] has no row in compat.json.`);
    for (const row of rows) {
      const same = rel.filter((s) => s.dataShape === row.dataShape);
      const first = same[same.length - 1];
      if (first && row.firstServerVersion !== first.version)
        add(
          first.line,
          `compat.json says the first server with data shape ${row.dataShape} is ${row.firstServerVersion ?? "null"}, but here it is ${first.version}.`,
        );
      if (!first && row.firstServerVersion)
        add(null, `compat.json names server ${row.firstServerVersion} for data shape ${row.dataShape}, but no section has it.`);
      const phones = same.filter((s) => s.phoneVersion);
      const firstPhone = phones[phones.length - 1];
      if (firstPhone && row.firstPhoneVersion !== firstPhone.phoneVersion)
        add(
          firstPhone.line,
          `compat.json says the first phone with data shape ${row.dataShape} is ${row.firstPhoneVersion ?? "null"}, but here it is ${firstPhone.phoneVersion}.`,
        );
      if (!firstPhone && row.firstPhoneVersion)
        add(null, `compat.json names phone ${row.firstPhoneVersion} for data shape ${row.dataShape}, but no section names it.`);
    }
  }

  // Store limits: every phone line must fit Google Play's limit on its own, and each section's
  // store notes must fit the App Store and TestFlight.
  for (const s of parsed.sections) {
    for (const l of storeLines(s))
      if (l.text.length + 2 > STORE_LIMITS.play)
        add(l.line, `This line is ${l.text.length + 2} characters in the store notes; Google Play allows ${STORE_LIMITS.play}.`);
    const notes = storeText(s);
    if (notes.length > STORE_LIMITS.appstore)
      add(
        s.line,
        `${label(s)}'s store notes are ${notes.length} characters; the App Store and TestFlight allow ${STORE_LIMITS.appstore}.`,
      );
  }

  // The links at the bottom.
  const want = expectedLinks(parsed, options.repoUrl);
  for (const [name, url] of want) {
    const have = parsed.links.get(name);
    if (!have) add(null, `The link line "[${name}]: ${url}" is missing at the bottom.`);
    else if (have.url !== url) add(have.line, `The link for [${name}] should be ${url}.`);
  }
  for (const [name, have] of parsed.links)
    if (!want.has(name) && (name === "Unreleased" || isRelease(name)))
      add(have.line, `The link [${name}] has no section.`);

  // Tags: each release tag has a section; each section but the newest has its tag (the newest may
  // be waiting for it: the tag is made after the stamped file is merged).
  if (options.tags) {
    const tagged = new Set(options.tags.filter((t) => /^v\d+\.\d+\.\d+$/.test(t)).map((t) => t.slice(1)));
    for (const v of tagged) if (!seen.has(v)) add(null, `The tag v${v} has no section in CHANGELOG.md.`);
    rel.slice(1).forEach((s) => {
      if (!tagged.has(s.version as string)) add(s.line, `[${s.version}] has no tag v${s.version}.`);
    });
  }

  return problems.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}

function label(s: Section): string {
  return s.unreleased ? "[Unreleased]" : `[${s.version}]`;
}

function groupIndex(key: GroupKey): number {
  return GROUPS.findIndex((g) => g.key === key);
}

/** A section's lines in group order, then file order. */
export function orderedLines(s: Section): ChangeLine[] {
  return [...s.lines].sort((a, b) => groupIndex(a.group) - groupIndex(b.group) || a.line - b.line);
}

/** Lines a store shows: for staff or admins, on the phone. */
export function storeLines(s: Section): ChangeLine[] {
  return orderedLines(s).filter((l) => (l.audience === "staff" || l.audience === "admins") && l.platforms.includes("phone"));
}

function storeText(s: Section): string {
  return storeLines(s)
    .map((l) => `- ${l.text}`)
    .join("\n");
}

function shapeLine(phone: string | null, shape: number): string {
  return phone ? `Phone ${phone} · data shape ${shape}` : `Data shape ${shape}`;
}

export class ChangelogError extends Error {}

export function findSection(parsed: Parsed, which: string): Section {
  const s =
    which === "unreleased" || which === "Unreleased"
      ? parsed.sections.find((x) => x.unreleased)
      : parsed.sections.find((x) => x.version === which.replace(/^v/, ""));
  if (!s) throw new ChangelogError(`No section [${which}] in CHANGELOG.md.`);
  return s;
}

/** One section as text for a place. Store text over the store's limit is refused. */
export function render(text: string, which: string, target: RenderTarget): string {
  const parsed = parseChangelog(text);
  if (parsed.problems.length) throw new ChangelogError(formatProblems(parsed.problems));
  const s = findSection(parsed, which);
  if (target === "testflight" || target === "appstore" || target === "play") {
    const notes = storeText(s);
    const limit = STORE_LIMITS[target];
    if (notes.length > limit)
      throw new ChangelogError(`${label(s)}'s notes for ${target} are ${notes.length} characters; the limit is ${limit}.`);
    return notes;
  }
  const out: string[] = [];
  if (!s.unreleased && s.dataShape) out.push(shapeLine(s.phoneVersion, s.dataShape), "");
  for (const g of GROUPS) {
    if (g.key === "upgradeNotes") {
      if (!s.upgradeNotes.length) continue;
      out.push(target === "docs" ? "### Upgrade notes (for IT)" : "### Upgrade notes", "");
      for (const u of s.upgradeNotes) out.push(`- ${u.text}`);
      out.push("");
      continue;
    }
    const lines = s.lines.filter((l) => l.group === g.key);
    if (!lines.length) continue;
    out.push(`### ${g.title}`, "");
    for (const l of lines)
      out.push(
        target === "github"
          ? `- [${l.audience}] [${l.platforms.join(", ")}] ${l.text}`
          : `- ${l.text} *(${l.audience === "it" ? "IT" : l.audience} · ${l.platforms.join(", ")})*`,
      );
    out.push("");
  }
  return out.join("\n").trimEnd();
}

export interface WhatsNewLine {
  group: LineGroup;
  audience: Audience;
  platforms: Platform[];
  text: string;
}
export interface WhatsNewRelease {
  version: string | null;
  date: string | null;
  phoneVersion: string | null;
  dataShape: number | null;
  unreleased: boolean;
  lines: WhatsNewLine[];
  upgradeNotes: string[];
}
export interface WhatsNew {
  about: string;
  /** The changelog is written in English; translations, when they come, sit beside it. */
  language: "en";
  releases: WhatsNewRelease[];
}

/** CHANGELOG.md as data for the apps (`build`). Refuses a file that can't be read. */
export function toWhatsNew(text: string): WhatsNew {
  const parsed = parseChangelog(text);
  if (parsed.problems.length) throw new ChangelogError(formatProblems(parsed.problems));
  return {
    about: "Made from CHANGELOG.md by scripts/release/changelog.ts build. Not committed: never edit it.",
    language: "en",
    releases: parsed.sections.map((s) => ({
      version: s.version,
      date: s.date,
      phoneVersion: s.phoneVersion,
      dataShape: s.dataShape,
      unreleased: s.unreleased,
      lines: orderedLines(s).map((l) => ({ group: l.group, audience: l.audience, platforms: l.platforms, text: l.text })),
      upgradeNotes: s.upgradeNotes.map((u) => u.text),
    })),
  };
}

export interface StampOptions {
  version: string;
  phone?: string | null;
  fixesOnly?: boolean;
  date: string;
  dataShape: number;
  repoUrl?: string;
}

/** The release step's rewrite of CHANGELOG.md (`stamp`). */
export function stamp(text: string, o: StampOptions): string {
  const parsed = parseChangelog(text);
  if (parsed.problems.length) throw new ChangelogError(formatProblems(parsed.problems));
  if (!isRelease(o.version)) throw new ChangelogError(`"${o.version}" is not a release number like 1.2.0.`);
  if (o.phone != null && !isRelease(o.phone))
    throw new ChangelogError(`"${o.phone}" is not a phone release number like 1.2.0.`);
  if (!isRealDate(o.date)) throw new ChangelogError(`"${o.date}" is not a date.`);
  if (!Number.isInteger(o.dataShape) || o.dataShape < 1) throw new ChangelogError(`"${o.dataShape}" is not a data shape.`);

  const rel = releases(parsed);
  const newest = rel[0]?.version ?? null;
  if (newest && compareRelease(o.version, newest) <= 0)
    throw new ChangelogError(`${o.version} is not higher than the newest release, ${newest}.`);
  const newestPhone = rel.find((s) => s.phoneVersion)?.phoneVersion ?? null;
  if (o.phone && newestPhone && compareRelease(o.phone, newestPhone) <= 0)
    throw new ChangelogError(`Phone ${o.phone} is not higher than phone ${newestPhone}, named in an earlier release.`);

  const top = parsed.sections[0];
  const empty = top.lines.length === 0 && top.upgradeNotes.length === 0;
  if (empty && !o.fixesOnly)
    throw new ChangelogError(
      "Nothing is listed under [Unreleased]. For a release of small fixes nobody would notice, pass --fixes-only.",
    );
  if (o.fixesOnly) {
    const [a, b, c] = o.version.split(".").map(Number);
    const prev = newest ? newest.split(".").map(Number) : null;
    if (!prev || a !== prev[0] || b !== prev[1] || c <= prev[2])
      throw new ChangelogError(`--fixes-only is for a patch release after an earlier one (${newest ?? "none yet"}).`);
  }

  const rows = text.replace(/\r\n?/g, "\n").split("\n");
  const linkLines = new Set(
    [...parsed.links].filter(([name]) => name === "Unreleased" || isRelease(name)).map(([, v]) => v.line - 1),
  );
  const out: string[] = [];
  rows.forEach((row, i) => {
    if (linkLines.has(i)) return;
    if (i === top.line - 1) {
      out.push("## [Unreleased]", "", `## [${o.version}] - ${o.date}`, "", shapeLine(o.phone ?? null, o.dataShape));
      if ((rows[i + 1] ?? "").trim() !== "") out.push("");
      return;
    }
    out.push(row);
  });
  while (out.length && out[out.length - 1].trim() === "") out.pop();

  const after = parseChangelog(out.join("\n") + "\n");
  const links = expectedLinks(after, o.repoUrl);
  out.push("");
  for (const [name, url] of links) out.push(`[${name}]: ${url}`);
  const result = out.join("\n") + "\n";
  const problems = parseChangelog(result).problems;
  if (problems.length) throw new ChangelogError(`The stamped file doesn't read back:\n${formatProblems(problems)}`);
  return result;
}

export function formatProblems(problems: Problem[], file = "CHANGELOG.md"): string {
  return problems.map((p) => `${file}${p.line ? `:${p.line}` : ""}: ${p.message}`).join("\n");
}

// ── Command line ───────────────────────────────────────────────────────────────────────────

function readDataShape(root: string): number {
  const file = join(root, "packages/shared/src/user/dataShape.ts");
  const m = /export const DATA_SHAPE = (\d+);/.exec(readFileSync(file, "utf8"));
  if (!m) throw new ChangelogError(`DATA_SHAPE not found in ${file}.`);
  return Number(m[1]);
}

function compatPath(root: string): string {
  return join(root, "packages/shared/src/version/compat.json");
}

function readCompat(root: string): { about?: string; rows: (CompatRow & Record<string, unknown>)[] } {
  return JSON.parse(readFileSync(compatPath(root), "utf8"));
}

function releaseTags(root: string): string[] {
  try {
    return execFileSync("git", ["tag", "--list", "v*"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })
      .split("\n")
      .map((t) => t.trim())
      .filter(Boolean);
  } catch {
    throw new ChangelogError("--tags needs a git checkout with its tags (in CI: fetch-depth 0).");
  }
}

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  if (i === -1) return undefined;
  const v = args[i + 1];
  if (v === undefined || v.startsWith("--")) throw new UsageError(`${name} needs a value.`);
  args.splice(i, 2);
  return v;
}

function flag(args: string[], name: string): boolean {
  const i = args.indexOf(name);
  if (i === -1) return false;
  args.splice(i, 1);
  return true;
}

class UsageError extends Error {}

const USAGE = `Usage:
  changelog.ts check [--tags]
  changelog.ts build [--out <file>]
  changelog.ts render <version|unreleased> --for ${RENDER_TARGETS.join("|")}
  changelog.ts stamp <version> [--phone <version>] [--fixes-only]
Every command takes --root <dir> (default: this repository).`;

export function main(argv: string[]): number {
  const args = [...argv];
  try {
    const rootArg = option(args, "--root");
    const root = resolve(rootArg ?? join(dirname(fileURLToPath(import.meta.url)), "../.."));
    const command = args.shift();
    const changelogPath = join(root, "CHANGELOG.md");
    const read = () => {
      if (!existsSync(changelogPath)) throw new ChangelogError(`${changelogPath} is missing.`);
      return readFileSync(changelogPath, "utf8");
    };

    if (command === "check") {
      const tags = flag(args, "--tags");
      if (args.length) throw new UsageError(`Unknown arguments: ${args.join(" ")}`);
      const text = read();
      const problems = checkChangelog(text, {
        compat: existsSync(compatPath(root)) ? readCompat(root).rows : undefined,
        tags: tags ? releaseTags(root) : undefined,
      });
      if (problems.length) {
        console.error(formatProblems(problems));
        console.error(`\n${problems.length} problem(s). The rules are at the top of CHANGELOG.md.`);
        return 1;
      }
      const parsed = parseChangelog(text);
      const count = parsed.sections.reduce((n, s) => n + s.lines.length + s.upgradeNotes.length, 0);
      console.log(`CHANGELOG.md is fine: ${releases(parsed).length} release(s), ${count} line(s).`);
      return 0;
    }

    if (command === "build") {
      const out = resolve(root, option(args, "--out") ?? GENERATED_PATH);
      if (args.length) throw new UsageError(`Unknown arguments: ${args.join(" ")}`);
      const data = toWhatsNew(read());
      mkdirSync(dirname(out), { recursive: true });
      writeFileSync(out, JSON.stringify(data, null, 2) + "\n");
      console.log(`What's new: ${data.releases.length} section(s) written to ${out}.`);
      return 0;
    }

    if (command === "render") {
      const target = option(args, "--for");
      const which = args.shift();
      if (!which || !target || args.length) throw new UsageError("render needs a version (or unreleased) and --for.");
      if (!(RENDER_TARGETS as readonly string[]).includes(target))
        throw new UsageError(`--for takes ${RENDER_TARGETS.join(", ")}.`);
      const text = render(read(), which, target as RenderTarget);
      if (!text) console.error(`No lines for ${target} in [${which}].`);
      else console.log(text);
      return 0;
    }

    if (command === "stamp") {
      const phone = option(args, "--phone") ?? null;
      const fixesOnly = flag(args, "--fixes-only");
      const version = args.shift();
      if (!version || args.length) throw new UsageError("stamp needs one version.");
      const dataShape = readDataShape(root);
      const compat = readCompat(root);
      const top = compat.rows[0];
      if (!top || top.dataShape !== dataShape)
        throw new ChangelogError(`compat.json's top row is not data shape ${dataShape} (DATA_SHAPE): fix that first.`);
      const pkgPath = join(root, "apps/web/package.json");
      const pkg = readFileSync(pkgPath, "utf8");
      if (!/"version":\s*"[^"]*"/.test(pkg)) throw new ChangelogError(`No "version" in ${pkgPath}.`);

      const stamped = stamp(read(), { version, phone, fixesOnly, date: localDate(), dataShape });
      if (top.firstServerVersion === null) top.firstServerVersion = version;
      if (phone && top.firstPhoneVersion === null) top.firstPhoneVersion = phone;
      writeFileSync(changelogPath, stamped);
      writeFileSync(compatPath(root), JSON.stringify(compat, null, 2) + "\n");
      writeFileSync(pkgPath, pkg.replace(/"version":\s*"[^"]*"/, `"version": "${version}"`));
      console.log(`Stamped ${version}${phone ? ` with phone ${phone}` : ""} (data shape ${dataShape}).`);
      console.log("Changed: CHANGELOG.md, apps/web/package.json, packages/shared/src/version/compat.json.");
      return 0;
    }

    throw new UsageError(command ? `Unknown command "${command}".` : "No command.");
  } catch (e) {
    if (e instanceof UsageError) {
      console.error(`${e.message}\n\n${USAGE}`);
      return 2;
    }
    if (e instanceof ChangelogError) {
      console.error(e.message);
      return 1;
    }
    throw e;
  }
}

const invoked = process.argv[1] ? resolve(process.argv[1]) : "";
if (invoked === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
