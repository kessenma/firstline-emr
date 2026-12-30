#!/usr/bin/env bash
# Simulated pushes for the iPhone simulator (docs/features/notification-taps/plan.md, Phase 3).
#
#   scripts/notifications/sim-push.sh write <dir> [--seed <email>...]
#       One .apns file per catalog kind (sim-push.ts; --seed needs the local stack's DATABASE_URL
#       and writes real rows, so a tap loads its notice). Lists them in <dir>/kinds.txt.
#   scripts/notifications/sim-push.sh push <udid> <dir> [kind...]
#       xcrun simctl push each file (every kind in kinds.txt when none is named), 3 s apart.
#
# The app must have notification permission: it asks after sign-in on a server with Apple push
# (never on a demo). Without it simctl says "Source is not authorized".
set -euo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
bundle="care.firstline"

usage() {
  sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
  exit 1
}

cmd="${1:-}"
case "$cmd" in
  write)
    [ $# -ge 2 ] || usage
    dir="$2"
    shift 2
    exec bun "$here/sim-push.ts" --out "$dir" "$@"
    ;;
  push)
    [ $# -ge 3 ] || usage
    udid="$2"
    dir="$3"
    shift 3
    if [ $# -eq 0 ]; then
      [ -f "$dir/kinds.txt" ] || { echo "✖ $dir/kinds.txt is missing: run write first" >&2; exit 1; }
      set -- $(cat "$dir/kinds.txt")
    fi
    n=0
    for kind in "$@"; do
      file="$dir/$kind.apns"
      [ -f "$file" ] || { echo "✖ no file for $kind" >&2; exit 1; }
      if [ "$n" -gt 0 ]; then sleep 3; fi
      xcrun simctl push "$udid" "$bundle" "$file"
      n=$((n + 1))
    done
    ;;
  *)
    usage
    ;;
esac
