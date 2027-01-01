import { readFileSync } from "node:fs";
import path from "node:path";
import { findRepoRoot } from "./code-refs.mjs";

/**
 * What's new, read at build time from the file `scripts/release/changelog.ts build` makes out of
 * CHANGELOG.md (docs/features/versions-and-whats-new/plan.md, D8). The docs import no workspace
 * package, so the shape is repeated here and the file is read by path. `pnpm build` and
 * `pnpm dev` run the script first; without the file the build stops here on purpose, so the
 * page never ships empty.
 */
export const WHATS_NEW_FILE = "packages/shared/src/whatsNew/whats-new.generated.json";

export type WhatsNewGroup = "added" | "changed" | "deprecated" | "removed" | "fixed" | "security";

export interface WhatsNewLine {
  group: WhatsNewGroup;
  audience: "staff" | "admins" | "it";
  platforms: ("web" | "phone" | "server")[];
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

export const GROUP_TITLES: Record<WhatsNewGroup, string> = {
  added: "Added",
  changed: "Changed",
  deprecated: "Deprecated",
  removed: "Removed",
  fixed: "Fixed",
  security: "Security",
};

export const AUDIENCE_LABELS: Record<WhatsNewLine["audience"], string> = {
  staff: "Staff",
  admins: "Admins",
  it: "IT",
};

export function readWhatsNew(): WhatsNewRelease[] {
  const file = path.join(findRepoRoot(), WHATS_NEW_FILE);
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    throw new Error(
      `${WHATS_NEW_FILE} is missing. Run "node scripts/release/changelog.ts build" (or bun) from the repository root; pnpm build and pnpm dev in apps/docs do it first.`,
    );
  }
  const data = JSON.parse(raw) as { releases?: WhatsNewRelease[] };
  if (!Array.isArray(data.releases)) throw new Error(`${WHATS_NEW_FILE} has no releases list.`);
  return data.releases;
}

/** A release's heading: "1.2.0 · 20 January 2027", or "Not released yet". */
export function releaseTitle(r: WhatsNewRelease): string {
  if (r.unreleased || !r.version) return "Not released yet";
  if (!r.date) return r.version;
  const when = new Date(`${r.date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return `${r.version} · ${when}`;
}

/** The line under a release's heading: "Phone 1.2.0 · data shape 1". */
export function releaseSubtitle(r: WhatsNewRelease): string | null {
  if (r.unreleased || r.dataShape === null) return null;
  return r.phoneVersion ? `Phone ${r.phoneVersion} · data shape ${r.dataShape}` : `Data shape ${r.dataShape}`;
}

/** The page's content as Markdown, for "Copy Markdown", /llms.mdx and llms-full.txt. */
export function whatsNewMarkdown(releases: WhatsNewRelease[] = readWhatsNew()): string {
  const out: string[] = [];
  for (const r of releases) {
    out.push(`## ${releaseTitle(r)}`, "");
    const sub = releaseSubtitle(r);
    if (sub) out.push(sub, "");
    if (!r.lines.length && !r.upgradeNotes.length) out.push("Nothing listed yet.", "");
    for (const g of Object.keys(GROUP_TITLES) as WhatsNewGroup[]) {
      const lines = r.lines.filter((l) => l.group === g);
      if (!lines.length) continue;
      out.push(`### ${GROUP_TITLES[g]}`, "");
      for (const l of lines) out.push(`- ${l.text} (${AUDIENCE_LABELS[l.audience]}; ${l.platforms.join(", ")})`);
      out.push("");
    }
    if (r.upgradeNotes.length) {
      out.push("### Upgrade notes (for IT)", "");
      for (const u of r.upgradeNotes) out.push(`- ${u}`);
      out.push("");
    }
  }
  return out.join("\n").trim();
}
