# Bundled code lists

Reference data that ships with Firstline so a new install can search codes without downloading
anything. `scripts/load-codes.ts --startup` loads each file into `code_concepts` after the
migration gate; `scripts/load-codes.ts <list> [file]` loads it (or a newer file) by hand.

## icd10cm-2027.tsv.gz

ICD-10-CM, fiscal year 2027 (codes in use from October 1, 2026 to September 30, 2027): the 74,879
codes valid for coding, each with its long title exactly as published. Tab-separated, dotted code
first; the `#` lines at the top carry the attribution below.

- Source: National Center for Health Statistics (NCHS), Centers for Disease Control and
  Prevention (CDC), with the Centers for Medicare & Medicaid Services (CMS), US Department of
  Health and Human Services.
- Downloaded from
  <https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Publications/ICD10CM/2027/icd10cm-code-descriptions-2027.zip>
  (sha256 `93e3ad6004badf470c55bfe679b748ae88fd9b2b421851e409eec382c7713b9a`). CMS publishes the
  same text files as
  <https://www.cms.gov/files/zip/2027-code-descriptions-tabular-order.zip>, which is the copy
  OpenEMR ships in `contrib/icd10/`.
- Built from `icd10cm-order-2027.txt` (sha256
  `38981fb2c1226e2b92393cef7d921d2293494dd184b5ad039dde08e4b364265f`), the file OpenEMR's
  importer reads, keeping the rows flagged valid for coding (the ones OpenEMR's search offers).
  They are identical to `icd10cm-codes-2027.txt` in the same download.
- The material is available at no charge from the CDC website:
  <https://www.cdc.gov/nchs/icd/icd-10-cm/files.html>.
- Use of this material does not imply endorsement by CDC, NCHS, CMS, HHS or the US Government of
  Firstline EMR or of any product, service or organization using it.

ICD-10 is copyrighted by the World Health Organization, which authorized the US adaptation
(ICD-10-CM). CDC publishes ICD-10-CM as public-domain content on the conditions above:
attribution, no endorsement, no change to the substance, and a note that it is free from CDC.
The titles here are unchanged.

### Updating to a new edition

1. Download `icd10cm-code-descriptions-<year>.zip` from the CDC folder for the new fiscal year
   and unzip it.
2. From `apps/web`:

   ```sh
   bun scripts/load-codes.ts icd10cm <dir>/icd10cm-order-<year>.txt \
     --write-bundle data/codes/icd10cm-<year>.tsv.gz --source-url <zip url>
   ```

3. Point `bundledFile` and `edition` in `lib/codes/systems.ts` at the new file, delete the old
   one, and update this page (row count, URLs, checksums).
4. Rebuild the phone's offline subset from it: `bun scripts/phone-codes/build.ts` from the
   repository root (`scripts/phone-codes/README.md`).

The start-up load only adds codes that are missing, so changed titles reach an existing install
when someone runs `bun scripts/load-codes.ts icd10cm` there. No load ever deletes a code.
