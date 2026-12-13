# FHIR validator (second test partner)

Checks that Firstline's FHIR output is valid FHIR R4 on its own terms, not only "what OpenEMR
accepts" (plan: `docs/features/openemr-compatibility/README.md` → D1). It runs the official HL7
validator (`validator_cli.jar` from
[hapifhir/org.hl7.fhir.core](https://github.com/hapifhir/org.hl7.fhir.core/releases)) in an
`eclipse-temurin` JRE container. No Java is needed on the host, only Docker and `jq`.

```sh
scripts/fhir-validate/validate.sh <file>...
```

- A file is one FHIR JSON resource (a Bundle counts as one) or NDJSON: `x.ndjson` checks every
  line, `x.ndjson:3` only line 3.
- Prints each error as `<file>: error @ <FHIRPath> (line n): <message>`, then one line with the
  error, warning and note counts. `--verbose` lists warnings and notes too.
- Exit code: `0` no errors, `1` errors, `2` the script or the validator failed (missing file,
  Docker not running; the validator's full log is in `.cache/last-run.log`).

## Firstline's fixtures

```sh
cd apps/web && bun lib/fhir/scripts/dump-fixtures.ts /tmp/fhir-out && cd ../..
scripts/fhir-validate/validate.sh /tmp/fhir-out/*.json
```

`dump-fixtures.ts` writes Patient, Patient-empty, Organization, Location, Practitioner and a
collection Bundle of all of them, from the made-up fixtures in `apps/web/lib/fhir/__fixtures__/`.

## What it checks, and what it doesn't by default

- **FHIR version** 4.0.1 (`-version 4.0.1`), base resource definitions only: structure,
  cardinality, data types, required value sets that are bundled, invariants.
- **Terminology server: off.** Runs pass `-tx n/a`, so codes from big external code systems
  (SNOMED CT, LOINC, BCP-47 language tags, ...) aren't looked up; the validator warns that it
  couldn't check them. Reasons: a run then needs no internet, gives the same answer every time,
  and sends nothing to a public server. `--tx` checks codes against `tx.fhir.org` (internet
  needed; answers can change as that server changes).
- **Example addresses allowed.** The fixtures use `https://emr.example.org` as the server address
  (the repo is public), and the validator calls `example.org` URLs errors by default. The script
  passes `-allow-example-urls true`; `--strict-urls` turns the check back on. Real exports carry
  the server's own address, so this hides nothing in real output.
- **No profiles.** US Core and other implementation guides aren't loaded, so their extensions are
  unknown and their rules aren't applied. Load one with extra validator arguments after `--`
  (the first time with `--online`, so the package can be downloaded):

  ```sh
  scripts/fhir-validate/validate.sh --online Patient.json -- \
    -ig hl7.fhir.us.core#8.0.0 -profile http://hl7.org/fhir/us/core/StructureDefinition/us-core-patient
  ```

  OpenEMR's bulk export (`apps/web/lib/fhir/__fixtures__/openemr-8.6.0/`) uses US Core
  extensions, so check it with `-ig hl7.fhir.us.core#8.0.0`, or it reports every extension as
  unknown.

## Cache and network

- `.cache/` (gitignored) holds the validator jar (checked against the release's sha256), the FHIR
  package cache (`.cache/home/.fhir`, about 300 MB) and the last run's log.
- The first run downloads the jar and the FHIR R4 packages (about 25 s here). After that a run
  gets no network at all (`docker run --network none`, and the validator's
  `prohibitNetworkAccess` setting so it doesn't wait on registry lookups): about 6 s for the six
  fixture files. `--tx` and `--online` turn the network back on for that run.
- Delete `.cache/` to start over. `FHIR_VALIDATE_CACHE=<dir>` uses another folder.

## Container

`eclipse-temurin:21-jre` (multi-arch, so it runs natively on Apple silicon), memory limit 2 GB
(Java heap 1.5 GB), removed after each run (`--rm`, and `docker rm -f` if the script is
interrupted). `FHIR_VALIDATE_IMAGE` picks another image.

To move to a newer validator, change `VALIDATOR_VERSION` and `VALIDATOR_SHA256` at the top of
`validate.sh` (`gh api repos/hapifhir/org.hl7.fhir.core/releases/latest --jq '.assets[] |
select(.name=="validator_cli.jar") | .digest'`) and rerun the fixtures.
