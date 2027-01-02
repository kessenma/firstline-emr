# Oracle Health–shaped records (synthetic)

Made up by hand, not copied from Oracle's sandbox: Oracle's API terms keep its data its own
(`docs/features/ehr-exchange/research/02-oracle-health.md` §7). The **shape** follows what the open
sandbox returned on 2026-12-29 (`docs/features/ehr-exchange/research/04-sample-mapping.md`):

- `Patient.identifier.type` lists Oracle's own code set (`.../codeSet/4`) first and the HL7
  v2-0203 code (`MR`) second.
- A blood pressure Observation is one reading (85354-9) whose components list Oracle's code
  (`.../codeSet/72`) first, then the LOINC codes.

The tenant id in the code-set URLs is made up. Names, ids and values are invented.
