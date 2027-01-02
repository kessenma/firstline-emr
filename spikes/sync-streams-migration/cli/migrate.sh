#!/bin/sh
# Runs the vendor's converter (npm package `powersync`, pinned in package.json) on a copy of the
# rules from origin/main, with an empty HOME: no login, no linked instance, no cloud.
# Writes ../generated/. Exit 0 = both runs did what the README says.
set -u
cd "$(dirname "$0")"
export PATH="${NODE_BIN:-/Users/ke/.hermes/tools/node-26.12.1-darwin-arm64/bin}:$PATH"
[ -x node_modules/.bin/powersync ] || npm install --no-audit --no-fund >/dev/null
G=../generated
mkdir -p "$G"
git show origin/main:apps/powersync-server/config/sync-rules.yaml > "$G/sync-rules.input.yaml"
EMPTY_HOME="$(mktemp -d "${TMPDIR:-/tmp}/pss-home.XXXX")"
run() { (cd "$EMPTY_HOME" && env -u PS_ADMIN_TOKEN -u INSTANCE_ID -u API_URL -u PROJECT_ID -u ORG_ID \
  HOME="$EMPTY_HOME" XDG_CONFIG_HOME="$EMPTY_HOME/.config" "$OLDPWD/node_modules/.bin/powersync" "$@"); }
echo "== powersync $(node_modules/.bin/powersync --version)"
echo "== 1. the file as it is on origin/main"
run migrate sync-rules --input-file "$PWD/$G/sync-rules.input.yaml" --output-file "$PWD/$G/unused.yaml" > "$G/tool-run-1.txt" 2>&1
echo "exit $?" >> "$G/tool-run-1.txt"; cat "$G/tool-run-1.txt"
echo "== 2. the same file with the column names key and plan in double quotes"
sed -E -e '/^ *(- SELECT id, key, name|last_clear_fluids_at, history, plan,)/ s/(^|[ ,])(key|plan),/\1"\2",/' \
  "$G/sync-rules.input.yaml" > "$G/sync-rules.quoted.yaml"
diff "$G/sync-rules.input.yaml" "$G/sync-rules.quoted.yaml" | grep -c '^>' | sed 's/^/lines changed: /'
run migrate sync-rules --input-file "$PWD/$G/sync-rules.quoted.yaml" --output-file "$PWD/$G/sync-streams.tool-draft.yaml" > "$G/tool-run-2.txt" 2>&1
echo "exit $?" >> "$G/tool-run-2.txt"; cat "$G/tool-run-2.txt"
rm -rf "$EMPTY_HOME" "$G/unused.yaml"
echo "== files the tool wrote in the empty HOME: none expected"
