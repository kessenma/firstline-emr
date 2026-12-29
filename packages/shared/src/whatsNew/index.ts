// @firstline/shared/whatsNew — What's new in the phone and web apps
// (docs/features/versions-and-whats-new/whats-new-in-the-apps.md).
//
// Pure functions only. The data, whats-new.generated.json (made by
// `scripts/release/changelog.ts build`, not committed), is imported by each app's own loader:
// apps/web/lib/whatsNew/data.ts and apps/mobile/src/whatsNew/data.ts.

export * from "./types";
export * from "./select";
export * from "./docsLinks";
