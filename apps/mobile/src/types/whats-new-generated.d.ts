// src/types/whats-new-generated.d.ts
// The file `scripts/release/changelog.ts build` makes out of CHANGELOG.md. It isn't committed, so
// it is declared here (as unknown) for type checks on a clean clone; the loader checks it with
// parseWhatsNew (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W1).
declare module "@firstline/shared/whatsNew/whats-new.generated.json" {
  const value: unknown;
  export default value;
}
