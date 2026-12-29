#!/bin/sh
# build-whats-new.sh
# Writes packages/shared/src/whatsNew/whats-new.generated.json from CHANGELOG.md, which the app
# bundles (src/whatsNew/data.ts). The file isn't committed, so a fresh clone needs this before
# Metro starts; start.sh and run-android.sh run it, the Fastfile lanes run it for builds
# (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, F2).
# Uses Bun when installed, else Node (22.6 or newer reads the TypeScript directly).
set -e
ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
SCRIPT="$ROOT/scripts/release/changelog.ts"
if [ -x "$HOME/.bun/bin/bun" ]; then
  "$HOME/.bun/bin/bun" "$SCRIPT" build
elif command -v bun >/dev/null 2>&1; then
  bun "$SCRIPT" build
else
  node --experimental-strip-types --disable-warning=ExperimentalWarning \
    --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$SCRIPT" build
fi
