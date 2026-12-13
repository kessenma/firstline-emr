#!/usr/bin/env bash
# Validate FHIR R4 JSON files with the HL7 FHIR validator, run in a Java container.
#
#   scripts/fhir-validate/validate.sh [options] <file>... [-- <extra validator args>]
#
# A file is a FHIR JSON resource (any resource, a Bundle too) or NDJSON: `x.ndjson` validates
# every line, `x.ndjson:3` only line 3.
#
# Prints the errors, one per line, then one summary line with the warning count.
# Exit code: 0 no errors, 1 errors found, 2 the script or the validator failed.
#
# Options:
#   --tx        check codes against the public terminology server (tx.fhir.org; needs the
#               internet, slower, answers can change). Off by default: see README.md.
#   --online    let the validator reach the package registry (needed after adding -ig).
#   --verbose   also print warnings and notes.
#   --strict-urls  report example.org addresses as errors (the fixtures use them on purpose).
#
# Java runs only inside the container (eclipse-temurin JRE, 2 GB memory limit, removed after
# the run). The validator jar and the FHIR package cache live in .cache/ next to this script,
# so the first run fills about 500 MB and later runs work offline.

set -euo pipefail

VALIDATOR_VERSION="7.0.10"
VALIDATOR_SHA256="ffbde7e60e6a949a0bc6f73461732f06f47fad96e2df13bd95094c83e5143e37"
VALIDATOR_URL="https://github.com/hapifhir/org.hl7.fhir.core/releases/download/${VALIDATOR_VERSION}/validator_cli.jar"
IMAGE="${FHIR_VALIDATE_IMAGE:-eclipse-temurin:21-jre}"
FHIR_VERSION="4.0.1"
MEMORY="2g"
JAVA_HEAP="-Xmx1536m"

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CACHE="${FHIR_VALIDATE_CACHE:-$DIR/.cache}"
JAR="$CACHE/validator_cli-${VALIDATOR_VERSION}.jar"
# HL7's International Patient Summary package: Firstline's "no known allergies" code lives in
# its absent-unknown code system, which the validator can only resolve with the package loaded.
IPS_PACKAGE="hl7.fhir.uv.ips#1.1.0"
# US Core: the chief complaint category (health-concern) is in its condition-category code system.
# Loaded explicitly so offline runs resolve it the same way as the first, online run.
US_CORE_PACKAGE="hl7.fhir.us.core#6.1.0"
WARM="$CACHE/warm-${VALIDATOR_VERSION}-ips-1.1.0-uscore-6.1.0"

die() { echo "validate.sh: $*" >&2; exit 2; }
note() { echo "validate.sh: $*" >&2; }

usage() { sed -n '2,21p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'; exit 2; }

use_tx=0 online=0 verbose=0 strict_urls=0
inputs=() extra=()
while [ $# -gt 0 ]; do
  case "$1" in
    --tx) use_tx=1 ;;
    --online) online=1 ;;
    --verbose|-v) verbose=1 ;;
    --strict-urls) strict_urls=1 ;;
    -h|--help) usage ;;
    --) shift; extra=("$@"); break ;;
    -*) die "unknown option $1 (see --help)" ;;
    *) inputs+=("$1") ;;
  esac
  shift
done
[ ${#inputs[@]} -gt 0 ] || usage

command -v docker >/dev/null || die "docker is not installed"
command -v jq >/dev/null || die "jq is not installed"
docker info >/dev/null 2>&1 || die "docker is not running"

mkdir -p "$CACHE/home"

# --- the validator jar (downloaded once, checked against the release's sha256) ---
if [ ! -f "$JAR" ]; then
  note "downloading validator_cli.jar ${VALIDATOR_VERSION} (about 200 MB, once)"
  curl -fsSL -o "$JAR.part" "$VALIDATOR_URL" || die "download failed: $VALIDATOR_URL"
  got="$(shasum -a 256 "$JAR.part" 2>/dev/null || sha256sum "$JAR.part")"
  got="${got%% *}"
  if [ "$got" != "$VALIDATOR_SHA256" ]; then
    rm -f "$JAR.part"
    die "sha256 mismatch for validator_cli.jar (got $got)"
  fi
  mv "$JAR.part" "$JAR"
fi

# --- stage the inputs: one JSON file per resource, in a folder the container mounts ---
RUN="$(mktemp -d "$CACHE/run.XXXXXX")"
CONTAINER="fhir-validate-$$"
cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
  rm -rf "$RUN"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

mkdir -p "$RUN/in"
names=()   # staged file name, parallel with labels
labels=()  # what the user passed (path, or path:line for NDJSON)
stage() {  # <label> <source file or -> (reads stdin when -)
  local n; n="$(printf '%03d' ${#names[@]}).json"
  if [ "$2" = "-" ]; then cat > "$RUN/in/$n"; else cp "$2" "$RUN/in/$n"; fi
  names+=("$n"); labels+=("$1")
}

for arg in "${inputs[@]}"; do
  path="$arg" line=""
  case "$arg" in
    *.ndjson:*) path="${arg%:*}"; line="${arg##*:}" ;;
  esac
  [ -f "$path" ] || die "no such file: $path"
  case "$path" in
    *.ndjson)
      if [ -n "$line" ]; then
        case "$line" in ''|*[!0-9]*) die "bad line number in $arg" ;; esac
        content="$(sed -n "${line}p" "$path")"
        [ -n "$content" ] || die "$path has no line $line"
        stage "$arg" - <<< "$content"
      else
        k=0
        while IFS= read -r content || [ -n "$content" ]; do
          k=$((k + 1))
          [ -n "$content" ] || continue
          stage "$path:$k" - <<< "$content"  # not a pipe: stage must run in this shell
        done < "$path"
      fi
      ;;
    *) stage "$arg" "$path" ;;
  esac
done
[ ${#names[@]} -gt 0 ] || die "nothing to validate"

# --- run the validator ---
args=(-version "$FHIR_VERSION" -output /work/out.json -ig "$IPS_PACKAGE" -ig "$US_CORE_PACKAGE")
docker_net=()
if [ "$use_tx" = 1 ]; then
  args+=(-tx https://tx.fhir.org)
else
  args+=(-tx n/a)
fi
[ "$strict_urls" = 1 ] || args+=(-allow-example-urls true)

# Once the package cache is filled, runs without --tx/--online get no network at all: the same
# input gives the same answer, and the validator doesn't wait on registry lookups.
if [ -f "$WARM" ] && [ "$use_tx" = 0 ] && [ "$online" = 0 ]; then
  echo '{"prohibitNetworkAccess": true}' > "$RUN/offline-settings.json"
  args+=(-fhir-settings /work/offline-settings.json)
  docker_net=(--network none)
elif [ ! -f "$WARM" ]; then
  note "first run: downloading the FHIR R4 packages into $CACHE (once)"
fi

for n in "${names[@]}"; do args+=("/work/in/$n"); done
[ ${#extra[@]} -eq 0 ] || args+=("${extra[@]}")

set +e
docker run --rm --name "$CONTAINER" --memory "$MEMORY" ${docker_net[@]+"${docker_net[@]}"} \
  -v "$CACHE:/cache" -v "$RUN:/work" \
  "$IMAGE" java "$JAVA_HEAP" -Duser.home=/cache/home -jar "/cache/${JAR##*/}" "${args[@]}" \
  > "$CACHE/last-run.log" 2>&1
status=$?
set -e

if [ ! -s "$RUN/out.json" ]; then
  tail -n 30 "$CACHE/last-run.log" >&2
  die "the validator wrote no results (exit $status; full log: $CACHE/last-run.log)"
fi
[ -f "$WARM" ] || touch "$WARM"

# --- report ---
# One OperationOutcome per file (a Bundle of them for several files). Each names its file in
# the operationoutcome-file extension; map the staged name back to what the user passed.
map="$(for i in "${!names[@]}"; do printf '%s\t%s\n' "/work/in/${names[$i]}" "${labels[$i]}"; done |
  jq -Rn '[inputs | split("\t") | {key: .[0], value: .[1]}] | from_entries')"

jq -r --argjson map "$map" --argjson verbose "$verbose" '
  (if .resourceType == "Bundle" then [.entry[].resource] else [.] end) as $oos
  | [ $oos[] as $oo
      | ($oo.extension // [] | map(select(.url | endswith("operationoutcome-file")))[0].valueString) as $f
      | ($oo.issue // [])[]
      # A file with no issues gets one "All OK" note; skip it.
      | select((.details.text // "") != "All OK")
      | { file: ($map[$f] // $f),
          severity: (if .severity == "fatal" then "error" else .severity end),
          where: ((.expression // .location // ["?"])[0]),
          line: ((.extension // []) | map(select(.url | endswith("issue-line")))[0].valueInteger),
          text: (.details.text // .diagnostics // "") } ] as $all
  | ($all | map(select(.severity == "error"))) as $errors
  | ($all | map(select(.severity == "warning"))) as $warnings
  | ($all | map(select(.severity == "information"))) as $notes
  | ( (if $verbose == 1 then $all else $errors end)[]
      | "\(.file): \(.severity) @ \(.where)\(if .line then " (line \(.line))" else "" end): \(.text)" ),
    "\($oos | length) file(s): \($errors | length) error(s), \($warnings | length) warning(s), "
      + "\($notes | length) note(s)\(if $verbose == 1 then "" else " (--verbose lists warnings)" end)",
    "__ERRORS__=\($errors | length)"
' "$RUN/out.json" > "$RUN/report.txt" || die "could not read the validator results"

grep -v '^__ERRORS__=' "$RUN/report.txt"
errors="$(sed -n 's/^__ERRORS__=//p' "$RUN/report.txt")"
[ "$errors" = 0 ] || exit 1
exit 0
