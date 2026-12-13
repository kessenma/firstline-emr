# OpenEMR bulk export fixtures

NDJSON captured from the local test OpenEMR (`scripts/openemr-test/`), made-up data only.
Phase 2 import reads these.

| Folder | Image | How |
|---|---|---|
| `openemr-8.6.0/` (this folder) | `openemr/openemr:8.6.0` | `verify.ts` after `reset.sh`, `up.sh`, `register-clients.ts`, `seed.ts` |
| `../openemr-7.0.x/` | `openemr/openemr:7.0.0` (7.0.0 patch 2) | `v8-old-image.sh` |

- One file per resource type with at least one line, plus `manifest.json` (types the server
  listed in its export manifest, and the line counts kept).
- Only the seeded patients (`FLT-0001`…`FLT-0010`) and resources not tied to a patient
  (Organization, ...) are kept; the patients `verify.ts` creates for its checks are dropped.
- Ids are the server's uuids and change with every fresh server. Don't hard-code them in tests;
  find resources by `Patient.identifier` / names instead.
- What is missing is part of the finding (`fhir-mapping.md` → V8, V16): on 8.6.0 the export
  carries no MedicationRequest lines, and Condition lines carry `code.text` without codings.
