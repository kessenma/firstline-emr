// packages/shared/src/whatsNew/docsLinks.ts
//
// Links from the apps into the docs' What's new page (whats-new-in-the-apps.md, W8). The page
// gives each release an anchor (apps/docs/components/whats-new.tsx): `v<version>`, or
// `not-released-yet` for the section under `[Unreleased]`. docsLinks.test.ts fails when the page
// or that scheme changes.

import type { WhatsNewRelease } from "./types";

export const WHATS_NEW_DOCS_URL = "https://docs.firstline.care/about/whats-new/";

/** The anchor the docs page gives this release. */
export function releaseAnchor(release: Pick<WhatsNewRelease, "unreleased" | "version">): string {
  return release.unreleased || !release.version ? "not-released-yet" : `v${release.version}`;
}

/** The docs page, at one release when given. */
export function whatsNewDocsUrl(release?: Pick<WhatsNewRelease, "unreleased" | "version">): string {
  return release ? `${WHATS_NEW_DOCS_URL}#${releaseAnchor(release)}` : WHATS_NEW_DOCS_URL;
}
