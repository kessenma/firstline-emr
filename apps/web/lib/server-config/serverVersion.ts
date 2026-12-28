// apps/web/lib/server-config/serverVersion.ts
//
// This server's version number (docs/features/versions-and-whats-new/plan.md, D12). The image has
// no .git, so it is the first of:
//   1. FIRSTLINE_BUILD_VERSION: baked into the image from the FIRSTLINE_VERSION build argument
//      (apps/web/Dockerfile), written by scripts/release/version.sh from the nearest tag.
//   2. The version the release steps stamp into apps/web/package.json, when it is a full x.y.z.
//      An install that follows the `stable` branch always runs a release commit, so this is
//      its exact release.
//   3. "0.0.0-<short commit>" from SOURCE_COMMIT or the image's build commit, else
//      "0.0.0-unknown".
// A run-time FIRSTLINE_VERSION is never read: a value typed into Coolify would outlive updates.

import { NO_RELEASE, isReleaseVersion, parseSemver } from "@firstline/shared/version";
import { shortCommit } from "@/lib/cli/info";
import webPackage from "@/package.json";

export function serverVersion(
  env: Record<string, string | undefined> = process.env,
  stamped: unknown = webPackage.version,
): string {
  const built = env.FIRSTLINE_BUILD_VERSION?.trim();
  if (built && parseSemver(built)) return built;
  if (isReleaseVersion(stamped) && stamped !== NO_RELEASE) return stamped;
  const commit = shortCommit(env.SOURCE_COMMIT) ?? shortCommit(env.FIRSTLINE_BUILD_COMMIT);
  return `${NO_RELEASE}-${commit ?? "unknown"}`;
}
