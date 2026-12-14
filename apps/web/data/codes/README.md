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

## loinc-2.83-subset.tsv.gz

LOINC version 2.83 (released 2026-08-19): 179 terms, the vital signs and body measurements
OpenEMR and Firstline record (27) and common laboratory tests (152, including the pre-op set in
`packages/shared/src/visits/vitals.ts`). Each code carries its LOINC long common name
(`LONG_COMMON_NAME`) unchanged. The codes are listed in `LOINC_SUBSET` in `lib/codes/loinc.ts`; the
builder refuses any code that isn't `ACTIVE` or that carries a third-party copyright notice.
3.5 KB compressed, 11 KB unpacked.

- Source: LOINC, Regenstrief Institute, Inc. <https://loinc.org>. The full table
  (`Loinc_2.83.zip`, 88.5 MB) needs a free LOINC account.
- This copy was built without an account: each code's name, status and copyright field were
  looked up on HL7's public FHIR terminology server (`https://tx.fhir.org/r4`,
  `CodeSystem/$lookup`, which answered LOINC 2.83). Anyone with a LOINC account can rebuild it
  from the official table and should get the same lines (see below).

### Licence

The LOINC licence (<https://loinc.org/license>) lets anyone use, copy and distribute LOINC at no
cost. Section 10 allows portions of the LOINC table to be built into software if:

1. the product includes this notice, word for word:

   > This material contains content from LOINC (http://loinc.org). LOINC is copyright ©
   > Regenstrief Institute, Inc. and the Logical Observation Identifiers Names and Codes (LOINC)
   > Committee and is available at no cost under the license at http://loinc.org/license. LOINC®
   > is a registered United States trademark of Regenstrief Institute, Inc.

   For software distributed over the Internet the notice must be reachable from the page the
   product is downloaded from; for an online service, in its licence or terms of use;
2. terms with third-party copyright (mostly survey instruments) are left out or their terms
   followed: this subset has none;
3. each code keeps one of LOINC's own display names, unchanged: the long common name here.

The licence also forbids changing the content of LOINC fields (section 2) and using LOINC to build
a competing standard (section 1). The notice above is in this file's header and in
`LOINC_NOTICE` (`lib/codes/loinc.ts`).

## rxnorm-prescribable-2026-12-07.tsv.gz

RxNorm, release of December 7, 2026, Current Prescribable Content: 21,628 concepts, one name per
RxCUI, of these term types: ingredients (IN, 5,904), precise ingredients such as salts (PIN, 1,967),
multiple-ingredient sets (MIN, 962), generic clinical drugs with strength and dose form (SCD,
12,140) and generic packs (GPCK, 655). Branded drugs, brand names, synonyms and other term types
are left out to keep it small. Names are RxNorm's own (SAB=RXNORM), unchanged. 253 KB
compressed, 1.1 MB unpacked.

- Source: US National Library of Medicine (NLM),
  <https://www.nlm.nih.gov/research/umls/rxnorm/docs/prescribe.html>.
- Downloaded from <https://download.nlm.nih.gov/rxnorm/RxNorm_full_prescribe_12072026.zip>
  (md5 `39d54c59bc981c02b063b8f053d0bcc4`, as published by NLM; sha256
  `aed29ece757239fb5fab943ae4ac779576b781c13631b497ad0f370885389487`), no login needed.
- Built from `rrf/RXNCONSO.RRF` in that download (sha256
  `1f6e2e84c2d90466a97fc5f6fbf2bf662d20671e8435b05c8ec9a8b9065b755c`).

### Terms

NLM provides the Current Prescribable Content "without any licensing restrictions": it holds only
RxNorm's own data (SAB=RXNORM) and names from FDA drug labels (SAB=MTHSPL); NLM describes it as
public domain. The rest of the full monthly RxNorm release comes from other publishers and needs
a UMLS licence; the reader keeps only SAB=RXNORM rows, so even a full release can't bring that
data in. NLM's RxNorm
terms of service (<https://www.nlm.nih.gov/research/umls/rxnorm/docs/termsofservice.html>) ask:

1. for this statement in any product that uses RxNorm data:

   > This product uses publicly available data courtesy of the U.S. National Library of Medicine
   > (NLM), National Institutes of Health, Department of Health and Human Services; NLM is not
   > responsible for the product and does not endorse or recommend this or any other product.

2. that anyone redistributing the data either keeps it current or says clearly that it may not
   be the most current data from NLM (this file's header says so; it names the release date);
3. that the NLM name and logo are not used with the product, and no NLM endorsement is implied.

The statement is in this file's header and in `RXNORM_NOTICE` (`lib/codes/rxnorm.ts`).

## Rebuilding the LOINC and RxNorm lists

From `apps/web`, with downloads kept outside the repository:

```sh
# RxNorm: the newest Current Prescribable Content (date in the file name, MMDDYYYY)
curl -O https://download.nlm.nih.gov/rxnorm/RxNorm_full_prescribe_<MMDDYYYY>.zip
unzip RxNorm_full_prescribe_<MMDDYYYY>.zip rrf/RXNCONSO.RRF
bun scripts/load-codes.ts rxnorm rrf/RXNCONSO.RRF \
  --write-bundle data/codes/rxnorm-prescribable-<YYYY-MM-DD>.tsv.gz \
  --source-url https://download.nlm.nih.gov/rxnorm/RxNorm_full_prescribe_<MMDDYYYY>.zip

# LOINC from the official table (LOINC account), or without one from a FHIR terminology server
bun scripts/load-codes.ts loinc <dir>/LoincTable/Loinc.csv \
  --write-bundle data/codes/loinc-<version>-subset.tsv.gz
bun scripts/load-codes.ts loinc --lookup https://tx.fhir.org/r4 \
  --write-bundle data/codes/loinc-<version>-subset.tsv.gz
```

Then point `bundledFile` and `edition` in `lib/codes/systems.ts` at the new files, delete the old
ones and update this page. `bun scripts/load-codes.ts loinc <Loinc.csv>` and
`bun scripts/load-codes.ts rxnorm <RXNCONSO.RRF>` also load a whole file into one install by hand
(every ACTIVE LOINC term without third-party copyright; the same RxNorm term types).
As with ICD-10-CM, the start-up load only adds missing codes and no load deletes one.
