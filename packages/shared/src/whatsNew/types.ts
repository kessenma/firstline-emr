// packages/shared/src/whatsNew/types.ts
//
// The shape of packages/shared/src/whatsNew/whats-new.generated.json, which
// `scripts/release/changelog.ts build` makes out of CHANGELOG.md (toWhatsNew there). It is
// repeated here because the apps can't import the script; whatsNewShape.test.ts runs toWhatsNew
// on a sample and checks the result with parseWhatsNew, so the two can't drift apart
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W1).

export const WHATS_NEW_GROUPS = ["added", "changed", "deprecated", "removed", "fixed", "security"] as const;
export type WhatsNewGroup = (typeof WHATS_NEW_GROUPS)[number];

export const WHATS_NEW_AUDIENCES = ["staff", "admins", "it"] as const;
export type WhatsNewAudience = (typeof WHATS_NEW_AUDIENCES)[number];

export const WHATS_NEW_PLATFORMS = ["web", "phone", "server"] as const;
export type WhatsNewPlatform = (typeof WHATS_NEW_PLATFORMS)[number];

export interface WhatsNewLine {
  /**
   * One of WHATS_NEW_GROUPS. A newer changelog may add a group an older app doesn't know:
   * groupLines shows those under "other" instead of failing.
   */
  group: string;
  audience: WhatsNewAudience;
  platforms: WhatsNewPlatform[];
  text: string;
}

export interface WhatsNewRelease {
  /** "1.2.0", or null for the section under `## [Unreleased]`. */
  version: string | null;
  /** "2027-01-20", or null when not released. */
  date: string | null;
  /** The phone app's marketing version this release shipped as, e.g. "1.0.0". */
  phoneVersion: string | null;
  dataShape: number | null;
  unreleased: boolean;
  lines: WhatsNewLine[];
  upgradeNotes: string[];
}

export interface WhatsNew {
  about: string;
  language: "en";
  /** Newest first; `[Unreleased]`, when there, is the first. */
  releases: WhatsNewRelease[];
}

/** Who is reading: staff see staff lines; admins see staff and admin lines (W2). */
export type WhatsNewReader = "staff" | "admin";
