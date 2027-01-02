// packages/shared/src/whatsNew/select.ts
//
// Pure rules for What's new in the phone and web apps
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md). The data comes in as an
// argument: each app's loader imports the generated file, tests use fixture.json (W1).

import { parseSemver } from "../version";
import {
  WHATS_NEW_AUDIENCES,
  WHATS_NEW_GROUPS,
  WHATS_NEW_PLATFORMS,
  type WhatsNew,
  type WhatsNewAudience,
  type WhatsNewGroup,
  type WhatsNewLine,
  type WhatsNewPlatform,
  type WhatsNewReader,
  type WhatsNewRelease,
} from "./types";

// ---------------------------------------------------------------------------------------------
// Reading the file

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const stringOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v : null);

function parseLine(raw: unknown): WhatsNewLine | null {
  if (!isObject(raw)) return null;
  const { group, audience, platforms, text } = raw;
  if (typeof group !== "string" || typeof text !== "string" || !text.trim()) return null;
  if (!(WHATS_NEW_AUDIENCES as readonly unknown[]).includes(audience)) return null;
  if (!Array.isArray(platforms)) return null;
  const known = platforms.filter((p): p is WhatsNewPlatform => (WHATS_NEW_PLATFORMS as readonly unknown[]).includes(p));
  if (!known.length) return null;
  return { group, audience: audience as WhatsNewAudience, platforms: known, text: text.trim() };
}

function parseRelease(raw: unknown): WhatsNewRelease | null {
  if (!isObject(raw)) return null;
  const unreleased = raw.unreleased === true;
  const version = stringOrNull(raw.version);
  if (!unreleased && !version) return null;
  const lines = Array.isArray(raw.lines) ? raw.lines.map(parseLine).filter((l): l is WhatsNewLine => l !== null) : [];
  const upgradeNotes = Array.isArray(raw.upgradeNotes)
    ? raw.upgradeNotes.filter((u): u is string => typeof u === "string" && u.trim() !== "")
    : [];
  return {
    version: unreleased ? null : version,
    date: unreleased ? null : stringOrNull(raw.date),
    phoneVersion: stringOrNull(raw.phoneVersion),
    dataShape: typeof raw.dataShape === "number" ? raw.dataShape : null,
    unreleased,
    lines,
    upgradeNotes,
  };
}

/**
 * Checks the generated file. Returns null when it isn't a What's new file at all; drops a line
 * or release it can't read (an audience or platform a newer changelog added) instead of failing,
 * so an old phone build never crashes on it.
 */
export function parseWhatsNew(raw: unknown): WhatsNew | null {
  if (!isObject(raw) || !Array.isArray(raw.releases)) return null;
  return {
    about: typeof raw.about === "string" ? raw.about : "",
    language: "en",
    releases: raw.releases.map(parseRelease).filter((r): r is WhatsNewRelease => r !== null),
  };
}

// ---------------------------------------------------------------------------------------------
// Who sees which lines (W2)

const READER_AUDIENCES: Record<WhatsNewReader, readonly WhatsNewAudience[]> = {
  staff: ["staff"],
  admin: ["staff", "admins"],
};

/** The lines of one release this reader sees on these platforms. `it` lines never show in the apps' lists. */
export function linesFor(
  release: WhatsNewRelease,
  reader: WhatsNewReader,
  platforms: readonly WhatsNewPlatform[],
): WhatsNewLine[] {
  const audiences = READER_AUDIENCES[reader];
  return release.lines.filter((l) => audiences.includes(l.audience) && l.platforms.some((p) => platforms.includes(p)));
}

export interface ReleaseView {
  release: WhatsNewRelease;
  lines: WhatsNewLine[];
}

/** Each release with this reader's lines; a release with none is left out (no empty sections). */
export function forReader(
  releases: readonly WhatsNewRelease[],
  reader: WhatsNewReader,
  platforms: readonly WhatsNewPlatform[],
): ReleaseView[] {
  return releases
    .map((release) => ({ release, lines: linesFor(release, reader, platforms) }))
    .filter((v) => v.lines.length > 0);
}

// ---------------------------------------------------------------------------------------------
// Which releases are current (W3)

export interface ReleaseSplit {
  /** Shown open, newest first: `[Unreleased]` when it applies, then the running release. */
  open: WhatsNewRelease[];
  /** Released before the running one, newest first: shown folded. */
  earlier: WhatsNewRelease[];
}

function splitAt(releases: readonly WhatsNewRelease[], running: WhatsNewRelease | undefined, withUnreleased: boolean): ReleaseSplit {
  const unreleased = withUnreleased ? releases.filter((r) => r.unreleased) : [];
  const released = releases.filter((r) => !r.unreleased);
  if (!running) return { open: unreleased, earlier: released };
  const after = released.slice(released.indexOf(running) + 1);
  return { open: [...unreleased, running], earlier: after };
}

/**
 * The phone: the release whose phone version is this app's marketing version. TestFlight and
 * development builds (`testBuild`) also show `[Unreleased]` on top, as "In testing"; App Store
 * builds never do. A build whose version no release names (a development build) shows
 * `[Unreleased]` only when it is a test build, with every release folded below.
 */
export function phoneReleases(whatsNew: WhatsNew, appVersion: string, testBuild: boolean): ReleaseSplit {
  const running = whatsNew.releases.find((r) => !r.unreleased && r.phoneVersion === appVersion.trim());
  return splitAt(whatsNew.releases, running, testBuild);
}

/**
 * The web: the release the server runs (`serverVersion()`: "1.2.0", "1.2.0+12.abc1234" twelve
 * commits after it, "0.0.0-abc1234" before any release, "0.0.0-unknown"). A server running
 * commits after its release (a test server on main) also shows `[Unreleased]`, as the docs page
 * does ("Not released yet").
 */
export function webReleases(whatsNew: WhatsNew, serverVersion: string | null | undefined): ReleaseSplit {
  const v = parseSemver(serverVersion ?? "");
  const base = v ? `${v.major}.${v.minor}.${v.patch}` : null;
  const pastRelease = !v || v.prerelease !== null || v.build !== null;
  const running = base ? whatsNew.releases.find((r) => !r.unreleased && r.version === base) : undefined;
  return splitAt(whatsNew.releases, running, pastRelease || !running);
}

// ---------------------------------------------------------------------------------------------
// Seen lines (W11)

/**
 * A line's key: FNV-1a (32 bit) of its text, as 8 hex characters. The text only, not the
 * version, so the release step renaming `[Unreleased]` to a version doesn't make lines a tester
 * already read new again.
 */
export function lineKey(text: string): string {
  let h = 0x811c9dc5;
  const s = text.trim().replace(/\s+/g, " ");
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const KEY = /^[0-9a-f]{8}$/;

/**
 * A stored seen set (a JSON array of keys, as text or already parsed). null when nothing was
 * stored; [] when what was stored can't be read, so a broken value never counts as a fresh install.
 */
export function parseSeen(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  let value = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((k): k is string => typeof k === "string" && KEY.test(k)))].sort();
}

/** True when this line isn't in the seen set (the "New" tag). Nothing stored: every line is new. */
export function isNewLine(line: WhatsNewLine, seen: readonly string[] | null): boolean {
  return !seen || !seen.includes(lineKey(line.text));
}

/** True when one of these lines is new (the web's dot, the phone's sheet). */
export function hasNewLines(lines: readonly WhatsNewLine[], seen: readonly string[] | null): boolean {
  return lines.some((l) => isNewLine(l, seen));
}

/**
 * The seen set after reading these lines: their keys only, so keys of lines that left the open
 * releases drop out and the set stays the size of one release.
 */
export function markSeen(lines: readonly WhatsNewLine[]): string[] {
  return [...new Set(lines.map((l) => lineKey(l.text)))].sort();
}

/** The seen set as stored (MMKV on the phone, user_settings.whats_new_seen on the web). */
export function serializeSeen(seen: readonly string[]): string {
  return JSON.stringify(seen);
}

// ---------------------------------------------------------------------------------------------
// The phone's launch sheet (W4, after Die Kartei's WhatsNew.launchPrompt)

export interface LaunchPromptInput {
  /** parseSeen of the stored value. */
  seen: string[] | null;
  /** This reader's phone lines in the open releases (forReader on phoneReleases(...).open). */
  openLines: readonly WhatsNewLine[];
  /** Nothing stored and no server chosen yet: a new install, not an update. */
  isFreshInstall: boolean;
  /** Demo servers: every visitor is new, so never. */
  isDemo: boolean;
  /** The DEBUG row: show it whatever is stored. */
  forced?: boolean;
}

export interface LaunchPrompt {
  show: boolean;
  /** Store this whether or not the sheet shows, so it asks once. */
  seen: string[];
}

export function launchPrompt(input: LaunchPromptInput): LaunchPrompt {
  const seen = markSeen(input.openLines);
  if (input.forced) return { show: true, seen };
  if (input.isDemo) return { show: false, seen };
  if (input.seen === null && input.isFreshInstall) return { show: false, seen };
  return { show: hasNewLines(input.openLines, input.seen), seen };
}

// ---------------------------------------------------------------------------------------------
// Showing the lines (W5)

export type WhatsNewGroupOrOther = WhatsNewGroup | "other";

export interface LineGroup {
  group: WhatsNewGroupOrOther;
  lines: WhatsNewLine[];
}

/** Lines by group in the changelog's order; a group this build doesn't know goes under "other". */
export function groupLines(lines: readonly WhatsNewLine[]): LineGroup[] {
  const known = (g: string): g is WhatsNewGroup => (WHATS_NEW_GROUPS as readonly string[]).includes(g);
  const order: WhatsNewGroupOrOther[] = [...WHATS_NEW_GROUPS, "other"];
  return order
    .map((group) => ({ group, lines: lines.filter((l) => (known(l.group) ? l.group : "other") === group) }))
    .filter((g) => g.lines.length > 0);
}

/** "An open case shows key facts (beta)." → the text without the marker, and beta: true (F12). */
export function splitBeta(text: string): { text: string; beta: boolean } {
  const m = /^(.*?)\s*\(beta\)\s*([.!]?)\s*$/i.exec(text);
  if (!m) return { text, beta: false };
  return { text: `${m[1]}${m[2]}`, beta: true };
}
