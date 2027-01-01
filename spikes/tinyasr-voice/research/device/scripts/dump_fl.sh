#!/bin/bash
# dump firstline files from a ref (read-only, git show) into fl/
set -u
REF=${REF:-origin/feat/tinyasr-voice}
OUT=~/.hermes/cache/scratch/voice-device-models/fl
mkdir -p "$OUT"
cd ~/ws/firstline-emr
tag=$(echo "$REF" | tr '/' '_')
while read -r f; do
  [ -z "$f" ] && continue
  dest="$OUT/${tag}__$(echo "$f" | tr '/' '_')"
  git show "$REF:$f" > "$dest" 2>/dev/null && echo "$(wc -l < "$dest") $f" || echo "MISSING $f"
done
