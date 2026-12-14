# Firstline FHIR fixtures

Made-up data only. Each file is a Firstline row shaped like the database returns it (timestamps
as ISO strings), except `incoming-*.json`, which are FHIR resources another system could send.

- `context.json`: the server URL and the pinned "now" the tests and the dump script use.
- `patient-full.json`, `patient-empty.json`, `organization.json`, `mission.json`, `staff.json`:
  mapper inputs. `patient-full.json` carries Telegram fields on purpose: they must never appear in
  the output.
- `encounter.json`, `observations.json`, `prescription-items.json` (Phase 4 contract): a visit,
  its vitals (temperature, blood pressure with components, height in cm, weight in lb) and labs
  (HbA1c, type and screen), and a three-drug prescription with its `rx_order_items` rows (item
  ids are `rxLineId(order id, position)`), all for `patient-full.json`'s patient.

Write the mapped FHIR resources for an external validator:

```sh
cd apps/web && bun lib/fhir/scripts/dump-fixtures.ts /path/to/out
```
