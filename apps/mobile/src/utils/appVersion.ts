// apps/mobile/src/utils/appVersion.ts
// How the app's own version reads on screen: the marketing version, then the build number in
// brackets, "1.0.141 (142)" (docs/features/versions-and-whats-new/plan.md, D2: one version per
// release, a build number per upload).

export function formatAppVersion(version: string | null | undefined, build: string | null | undefined): string {
  const v = (version ?? '').trim() || 'unknown';
  const b = (build ?? '').trim();
  return b && b !== v ? `${v} (${b})` : v;
}
