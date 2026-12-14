# The phone's offline ICD-10-CM list

The iPhone and Android app keep a small list of common ICD-10-CM codes so a problem's code can be
picked without a connection (OpenEMR plan, Q42). When the phone reaches the server it searches the
server's full list instead (`GET /api/icd10/search`). Both searches rank the same way (code
prefix first, then shortest titles; `searchCodeIndex` in `packages/shared/src/clinical/codeSearch.ts`).

Output: `apps/mobile/src/data/icd10cmCommon.ts` (the default list) and
`apps/mobile/src/data/icd10cmExtra.ts` (what the larger list adds, Q93), both generated; don't
edit by hand. Both ship in the app; the organization setting **Phones** (Organization Profile in
the admin dashboard, `organization_profile.phone_code_list`, sent to phones in
`GET /api/org/profile` as `phoneCodeList`) picks which list phones search.

## What goes in

Every code is taken, with its title unchanged, from the server's own copy
`apps/web/data/codes/icd10cm-<edition>.tsv.gz` (source and terms: `apps/web/data/codes/README.md`).
A jest test (`apps/mobile/src/utils/__tests__/icd10Codes.test.ts`) checks each code and title
against that file. The codes picked:

| Input | What it is |
|---|---|
| `survey-prefixes.tsv` | Diagnosis code prefixes recorded at least 10 times in two CDC/NCHS public-use surveys of US visits: NAMCS 2019 (office doctors) and NHAMCS 2022 (emergency departments). Unweighted counts of mentions, five diagnoses per visit. Written by `count-survey-codes.ts`. The default list takes prefixes with 20 or more mentions, the larger list all of them |
| `humanitarian.txt` | Categories common in humanitarian and low-resource settings that a US survey rarely records (cholera, malaria, measles, malnutrition, scabies, tetanus …). Picked by hand; edit freely |
| demo data | Codes used in `apps/web/scripts/seed-demo.ts` and `scripts/openemr-test/size/gen-patients.ts` |

Every valid code under a picked prefix goes in, except injury and poisoning codes (S, T) for
later encounters and sequelae: of those only the initial encounter (7th character A) is kept.

Result for FY2027: 3,922 codes, 268 KB as text in the app, 38 KB gzipped (the full list is
74,879 codes, 6.2 MB, 540 KB gzipped). The larger list adds 2,047 codes (5,969 together):
155 KB more text in the app, 20 KB gzipped.

## Rebuilding

From the repository root:

```sh
bun scripts/phone-codes/build.ts           # write apps/mobile/src/data/icd10cmCommon.ts
bun scripts/phone-codes/build.ts --check   # exit 1 if it is out of date
```

Rebuild after a new ICD-10-CM edition reaches `apps/web/data/codes/` (the jest test fails until
you do, because it reads the file of the phone list's edition) or after editing either list.

To recount the surveys (only needed to change the threshold or add a survey year):

```sh
bun scripts/phone-codes/count-survey-codes.ts --dir <download dir>
```

It downloads `namcs2019.zip` and `ed2022.zip` from
<https://ftp.cdc.gov/pub/Health_Statistics/NCHS/Datasets/> (checked by sha256) and reads the five
diagnosis fields at the positions given in the surveys' Stata dictionaries
(`Dataset_Documentation/NAMCS/2019/namdict2019.dct`,
`Dataset_Documentation/NHAMCS/stata/eddict2022.dct`). The survey files code diagnoses to four
characters (`E119` = E11.9, `I10-` = I10), so the prefixes are categories or one level below.
NCHS public-use data may be used for statistical reporting and analysis only; this keeps only
aggregate counts per code prefix.
