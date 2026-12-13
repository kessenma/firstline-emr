# Firstline FHIR fixtures

Made-up data only. Each file is a Firstline row shaped like the database returns it (timestamps
as ISO strings), except `incoming-*.json`, which are FHIR resources another system could send.

- `context.json`: the server URL and the pinned "now" the tests and the dump script use.
- `patient-full.json`, `patient-empty.json`, `organization.json`, `mission.json`, `staff.json`:
  mapper inputs. `patient-full.json` carries Telegram fields on purpose: they must never appear in
  the output.

Write the mapped FHIR resources for an external validator:

```sh
cd apps/web && bun lib/fhir/scripts/dump-fixtures.ts /path/to/out
```
