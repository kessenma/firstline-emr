# Phase 5B: routes and rights

Branch `feat/anes2-routes` off `origin/main`, after Phase 5 is merged and deployed. Web/server
lane. Read D1, D3, D9, D12, D14, D22, D23, D26 and the contract Phase 5 pushed.

**Starts:** after Phase 5. **Phone build:** no. **Migration, sync rule:** none (Phase 5).
**Pushes alone: yes.** It changes who may do what: the lead's settings right, the lead's right to
change two lists while the admin's switch is on, and who may take a request.

## Routes

All under `/api/anesthesia`, each with its rule in `apps/web/lib/demo/policy.ts`.

- **Entries:** the two entry tables join the generic entry routes (`ENTRY_ROUTE_SEGMENTS`,
  `ANESTHESIA_TABLE_ORDER`): append-only, strike, replace, addendum after signing, as for doses.
- **Short case:** `POST /api/anesthesia/cases` with `kind`: made running, today as its day in the
  mission's time zone, no template needed, never a status change on the patient.
- **Mission settings:** `apps/web/app/api/anesthesia/mission-settings/route.ts` (new). `GET` for
  any approved account (the settings in force); `PUT` for an admin or that mission's anesthesia
  lead, with the Beta feature on. Rule and reader in
  `apps/web/lib/anesthesia/missionSettings.ts` (new).
- **Requests:** `apps/web/app/api/anesthesia/requests/route.ts` and
  `apps/web/app/api/anesthesia/requests/[id]/route.ts` (new): ask, take, give back, give to a
  named person, withdraw, close. Logic in `apps/web/lib/anesthesia/requests.ts` (new). Every move
  writes one line to the request's history.
  - Who may take: a clinician on that mission who holds the Anesthesia specialty, the mission's
    anesthesia lead, an admin who is a clinician. Who may give it to someone: the lead and admins.
  - Until a request is taken it opens no chart for anyone. Kyle, Q71: "No: take it first, then
    read. Taking is one tap and can be given back". The guard test has a row for it: an open
    request gives nobody a chart they could not open before, the lead included.
  - "Now" sends one notice through `sendCaseNotice` to the people `callRecipients` names for the
    anesthesia gap, and to the lead. The asker's answer says how many people were told.
  - **Still not taken:** a "now" request nobody took after ten minutes (a constant in
    `packages/shared/src/anesthesia/requests.ts`, marked as a draft) tells the lead and the
    mission's planners once more, and tells the asker that it was passed up. Once, never again.
    It rides the sweep My cases already runs (`apps/web/lib/my-cases/sweep.ts`); confirm how that
    sweep is started before building on it, and name the one added call to that thread.
  - Taken, given back and closed each tell the asker.
  - Taking adds the care-team row as being put on a case does (`careTeamRoleFor`).
- **Lists:** `listWriteGate` in `apps/web/lib/anesthesia/http.ts` takes the list's name. An admin
  passes as today. An anesthesia lead passes for `drug_list` and `case_templates` only, only
  while the organization's switch is on, and only when they lead a mission that is not
  completed. The limit table and the clearance setting stay with admins whatever the switch says.
  `saveDrug` and `saveTemplate` write one line to `anesthesia_list_changes` in the same
  transaction, for admins too. A lead's change sends admins one in-app notice
  (`sendToAdmins`), at most one per person and list in an hour.
- **Paper pages:** `apps/web/app/api/patient/[id]/upload-photo/route.ts` accepts a case and the
  source `anesthesia_paper`. No new upload route.
- **The lead's notice:** `apps/web/lib/anesthesia/leadNotice.ts` (new), called from
  `apps/web/app/api/my-cases/roles/route.ts` when an anesthesia lead is marked (one line in that
  file, named to the My cases thread first).

## The guard test

`apps/web/lib/anesthesia/leadRights.guard.test.ts` (new). For an account that holds only the
anesthesia lead marker on mission A:

- it may read and change `mission_anesthesia_settings` of A, and of no other mission;
- with the switch off it may change neither list; with it on, `drug_list` and `case_templates`
  and nothing else (not the limit table, not the clearance setting, not the Beta switch);
- when A is completed, or the marker is taken away, both rights end at once;
- it opens no chart it could not open before: `apps/web/scripts/access-snapshot.ts` before and
  after gives equal files;
- the test also reads the code: every file that names the marker outside My cases' folders is on
  a short list with what it decides.

A second test keeps a template what it is: `validateTemplateInput` accepts a name, a technique,
steps, drug buttons and reminders, and a body with any other key is refused. A template holds no
dose, and a lead's edit cannot add one.

## Mount points in My cases' files

Each named to that thread before the phase starts, and each one line or one small block:
`gapsOf` gives a short case no surgeon gap; a list item carries `kind`; "Copy settings from"
takes `mission_anesthesia_settings`; the roles route calls the lead's notice.

## Tests

`apps/web/lib/anesthesia/round2.db.test.ts` (new) on a scratch database: every route per kind of
caller; an entry sent twice; a stop before its start; a request closed by a short case and not
by an unrelated operation; two takers; the still-not-taken notice sent once; the settings'
defaults with no row; a list changed by a lead with the switch on, refused with it off, and the
history line for each. Web types and tests, shared tests, against the baseline.

## Docs that travel with it

`apps/docs/content/docs/developers/access-control.mdx`: the lead's rights, in a table.

## Done when

The guard test and the database test pass, every route answers per the contract on a local
stack, and the report lists each right the phase added in one line each.

## Added on the night of 28 Dec 2026

Built on `feat/anes2-routes`. The work order's D32, as built:

- Every right this phase adds asks for three things at once: the marker by name
  (`anesthesia_lead`), current membership of that mission, and a mission that is not completed.
  `leadsMission` in `packages/shared/src/anesthesia/leadRights.ts` answers it;
  `apps/web/lib/anesthesia/leadStanding.ts` reads the three facts.
- The guard test (`apps/web/lib/anesthesia/leadRights.guard.test.ts`) walks one account through
  each state: marked and a member; the same account on another mission; the mission completed;
  the marker taken away; gone from the mission with the marker row still there; holding only
  `surgical_lead`; holding only a planner's marker. It also reads the code: no rule of this round
  counts marker rows.
- From the lead's read: taking a request needs a clinician account.
- It goes to `main` alone, after Phases 5 and 14.
