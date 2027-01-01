#!/bin/bash
# dump die-kartei files from a ref (read-only, git show) into dk/ with line numbers kept by read_file
set -u
REF=${REF:-origin/main}
OUT=~/.hermes/cache/scratch/voice-device-models/dk
mkdir -p "$OUT"
cd ~/ws/die-kartei
while read -r f; do
  [ -z "$f" ] && continue
  dest="$OUT/$(echo "$f" | tr '/' '__')"
  git show "$REF:$f" > "$dest" 2>/dev/null && echo "$(wc -l < "$dest") $f" || echo "MISSING $f"
done
