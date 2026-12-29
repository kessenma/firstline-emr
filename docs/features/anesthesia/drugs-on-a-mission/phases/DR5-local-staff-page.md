# Phase DR5: the page for local staff

Branch `feat/drugs-local-report` off `origin/main`. Web/server lane. Read D8, D9, D10, D13 and F6 to
F9 of [the plan](../README.md), then the prescription pages' check in full:
`apps/web/lib/rx-access-gate.ts` and `apps/web/lib/rx-access-policy.ts`.

**Starts:** after DR2B. **Phone build:** no.
**Migration:** its own, two server-only tables. No sync rule changes, so phones do not download
again; a test shows neither table is in a rule.
**Pushes alone: yes.** It adds a page outside sign-in that takes input. **The lead reads the
branch for security before it goes to `main`.**

## What a person can do after it

- A lead or an admin taps **Ask the clinic** on the Drugs page, names the person, picks 3, 7 or
  14 days, and gets a link and a six-digit code, shown once.
- The person opens the link, types the code, answers per drug, and sends.
- The lead sees the report beside the sheet, takes it or sets it aside, and can end the link.

## The design, in order

1. **The link** holds a random id and nothing else. The page lives under its own prefix, added to
   the list of pages outside sign-in in `apps/web/proxy.ts`.
2. **The check** is the prescription pages' check, called with counters and a table of its own.
   It is imported or its pure parts are; none of its files change. Every failure (unknown link,
   wrong code, ended, locked) gives one answer, except "wait" where the person has to be told.
3. **After the check** the browser holds a short-lived proof for that one link.
4. **What the page reads:** the organization's name, the mission's name, the name of the person
   asking, the sheet's drug names, strengths and count units. A test lists the fields of the answer and fails
   on any other.
5. **What it writes:** its own report row. Per listed drug: yes, no or not known; a number, only
   for a row that has a count unit, whole, from 1 to 999999, checked on the server; a short
   note. Up to 20 added names, each with a note and no number. The sender's name and role. Every text has a length cap, the body
   has a size cap, and nothing is stored as markup. A test sends more than each cap and a body
   with markup.
6. **What the lead does:** take all, take a line, set aside, end the link. Taking writes sheet
   rows through DR2's save, with `source` `local_report` and "reported by". A taken number takes
   the place of the sheet's on-site number; it is never added to it. Until it is taken it is in
   no filter and in no "short by" line.
7. **What ends a link:** its date; the lead; the report being taken; the mission being completed;
   the Beta feature being switched off.
8. **Limits:** the check's own; at most five open links per mission; at most ten sends per link.
9. **The demo:** a line in `apps/web/lib/demo/policy.ts`. Default here: links can be made and
   used, the report lands in the visitor's own copy, the reset removes it. The lead's security
   read may switch sending off on a demo; the page then shows and says so.
10. **A record of use:** each open and each send, with the time and the address as a hash. The
    lead sees "opened 3 times, sent once".

## Files

- `apps/web/db/schema/missionDrugReports.ts` (new) and one generated migration.
- `apps/web/lib/anesthesia/drugReports.ts` (new): make, check, read, send, take, end. The rule
  for what a send may hold sits in a pure file beside it, as the pharmacist's page keeps its
  write rule apart (`apps/web/lib/rx/pharmacyWrite.ts`), so it is tested without a request.
- `apps/web/app/api/mission-drug-report/[id]/unlock/route.ts`,
  `apps/web/app/api/mission-drug-report/[id]/route.ts` (new, outside sign-in) and
  `apps/web/app/api/anesthesia/drug-reports/route.ts` (new, for leads and admins).
- `apps/web/app/mission-drugs/[id]/page.tsx` and
  `apps/web/components/anesthesia-drugs/LocalReportView.tsx` (new).
- The side lists of the plan's Data model for the two tables.

## Tests

- The check: each failure answers the same; the waits grow; the cap locks; a lock here leaves a
  prescription's counters untouched (and the other way round).
- The page's answer holds only the fields of point 4.
- A send past each cap is refused; a send after the end is refused; a second send replaces the
  first and the first is kept.
- A number that is not whole, out of range, or for a row without a unit is refused and nothing
  is stored.
- Nothing reaches `mission_drug_sheet_rows` before a lead takes it. A taken number replaces and
  does not add.
- A lead of another mission can neither read nor take the report.
- The demo rule, and that the two tables are wiped by the reset.

## Looked at in a browser

A private window with no session: the link, a wrong code three times, the right code, the list on
a phone-sized window, send, open again. Then the lead's side: the report, take one line, take
all, end the link, open the ended link.

## Review stop: what to look at on the demo

- As a clinician: Drugs on this mission → **Ask the clinic** → a name → copy the link and code.
- Open the link in a private window; type the code; answer a few lines; Send.
- Back as the clinician: read the report, take one line, look at the sheet row.
- **DR5B** takes the notes.

## Docs that travel with it

New `apps/docs/content/docs/patients/for-local-staff.mdx`; the page's part of
`apps/docs/content/docs/clinicians/anesthesia/drugs-on-a-mission.mdx`;
`apps/docs/content/docs/leadership/data-and-privacy.mdx` (what someone outside is shown, what is
stored).

`CHANGELOG.md`, Added: `[staff] [web] Ask the clinic: a link for local staff to report which
drugs are on site (beta).`

## Done when

The tests above pass, the browser run is in screenshots, and the lead has read the branch and
written "read for security" with the date in the tracker before the push.
