#!/bin/sh
# Prints this checkout's version number for FIRSTLINE_VERSION
# (docs/features/versions-and-whats-new/plan.md, D12):
#   1.2.0             on the release tag v1.2.0
#   1.2.0+12.abc1234  twelve commits after it (SemVer build metadata: count and commit)
#   0.0.0-abc1234     when no release tag is reachable (a fresh repository, a fork without
#                     tags, or a shallow clone: fetch tags first)
# Release tags are v<major>.<minor>.<patch>, optionally with a prerelease part (v1.3.0-rc.1).
#
#   docker build -f apps/web/Dockerfile --build-arg FIRSTLINE_VERSION="$(scripts/release/version.sh)" .
set -eu

cd "$(dirname "$0")/../.."

sha=$(git rev-parse --short=7 HEAD)

if desc=$(git describe --tags --long --abbrev=7 --match 'v[0-9]*.[0-9]*.[0-9]*' 2>/dev/null); then
  # desc is v<version>-<count>-g<sha>; the version itself may contain hyphens.
  count=${desc%-g*}
  count=${count##*-}
  tag=${desc%-*-g*}
  version=${tag#v}
  if [ "$count" = "0" ]; then
    printf '%s\n' "$version"
  else
    printf '%s+%s.%s\n' "$version" "$count" "$sha"
  fi
else
  printf '0.0.0-%s\n' "$sha"
fi
