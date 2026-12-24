# Compliance and security evidence: plan

Status: questions answered (round 1), nothing built. Branch: `docs/compliance-plan`.
Code facts were read on `openemr` at `b948ec24` (15 Dec 2026) and checked again on `main` at
`ae8619ac` (19 Dec 2026), after `openemr` and the fix branches were merged.
Standards facts were checked on 15 Dec 2026; sources are at the end.

## Goal

Give an organization's leadership and IT one honest, checkable account of how Firstline protects
patient data, and give us a list of where it falls short.

## Why this is needed

- The site says "HIPAA Compliant" and "Self-Hosted, HIPAA-Compliant Infrastructure"
  (`apps/site/components/aboutPage/`: `AboutPageViewModel.ts`, `sections/StatisticsSection.tsx`,
  `animations/HipaaAnimation.tsx`). `SECURITY.md` and four docs pages say Firstline is not
  certified for HIPAA. A reader who finds both will trust neither.
- What Firstline does for security is spread over three docs pages (`self-hosting/security-checklist`,
  `leadership/data-and-privacy`, `leadership/status-and-limits`). No page answers "which rule does
  this cover, and what is left to us?"
- Nothing has been checked against a published standard, and no scanner runs on the code.
  `.github/workflows/` holds four workflows (schema check, docs code references, two deploys);
  none runs tests, type checks or a security scan.
- Neither `firstline.care` nor `app.firstline.care` serves a `security.txt`.

## What we can and can't say

This table is the core of the plan. Every public sentence about compliance must fit a "yes" row.

| Claim | Can we say it? | Why |
| --- | --- | --- |
| "HIPAA certified" | Never | No such certification exists; HHS endorses none |
| "HIPAA compliant" | No | Compliance belongs to the organization that holds the records. It includes staff training, policies and agreements that software can't supply |
| "Supports the HIPAA Security Rule's technical safeguards. Here is the mapping" | Yes, after Phase 2 | A table of each safeguard, what Firstline does, and what the organization must do |
| "Self-assessed against OWASP ASVS 5.0 Level 1 on (date), at (commit). Results here" | Yes, after Phase 3 | A self-assessment is a real, common claim when the results are published |
| "Mobile app tested with the OWASP MAS-L1 profile" | Yes, after Phase 3 | MASVS 2 has no levels of its own (F10); the profile names live in the testing guide |
| "GDPR compliant" | No | Same reason as HIPAA: the organization is the controller |
| "Independently tested" | Only after a paid penetration test | Phase 6, optional |
| "SOC 2", "ISO 27001", "ONC certified health IT" | No | Paid audits of a company or product. Out of scope (Non-goals) |

## Options looked at

| Option | What it gives | Cost | Verdict |
| --- | --- | --- | --- |
| HHS SRA Tool (v3.7, Windows app or Excel workbook) | A risk assessment for the organization that holds the records | Free. Many questions cover staff, buildings and policies | Not for the product. Later, a prefilled copy of the technical answers could help an organization (Phase 6) |
| HIPAA Security Rule mapping (45 CFR 164.312) | The page a compliance officer asks for: safeguard, what Firstline does, what you do | A few days of reading code and writing | Yes, Phase 2 |
| OWASP ASVS 5.0.0 | A requirement-by-requirement check of the web app and API. 345 requirements: 70 at Level 1, 183 more at Level 2, 92 more at Level 3 | Level 1 is a few days. Level 2 is weeks | Level 1 in Phase 3, then the Level 2 chapters that matter most for patient records |
| OWASP MASVS 2 with the MAS-L1 profile | The same for the phone app | A few days, needs release builds | Yes, Phase 3 |
| Scanners (Semgrep, ZAP, MobSF, dependency audit) | Machine-found problems, and a check that keeps running | Free. Results need sorting by hand | Yes, Phase 1, and Semgrep stays in CI |
| GDPR mapping (Articles 25 and 32) | The same page for European organizations | Small once the HIPAA mapping exists | Yes, Phase 2, right after the HIPAA mapping (Q1) |
| Penetration test by a firm | "Independently tested" | Paid | Later (Q8) |

## Outcome we want

- No public sentence claims more than the code backs.
- One docs page, "Security and compliance", that a leader can read in five minutes and a
  compliance officer can check line by line.
- A dated self-assessment against ASVS and MASVS, with the results published.
- Scans that run on every change, so the answer stays true.
- A private list of what was found, worked off in small branches.

## Non-goals

- **No certification or paid audit** (SOC 2, ISO 27001, HITRUST, ONC health IT certification).
- **No legal advice.** The mapping says what the software does, not whether an organization
  complies.
- **No policies for organizations** (training, incident response, agreements) beyond naming them
  in the "what you must do" column.
- **No new security features inside this plan.** Phase 4 lists fixes; anything larger than a
  small branch gets its own plan.
- **No unfixed weakness in this repository.** It is public (F13).

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | The site claims HIPAA compliance; the repo and docs say "not certified" | `apps/site/components/aboutPage/`, `SECURITY.md`, `apps/docs/content/docs/` (`index.mdx`, `self-hosting/getting-started.mdx`, `leadership/data-and-privacy.mdx`, `leadership/status-and-limits.mdx`) | Phase 0 fixes the wording first. It needs nothing else |
| F2 | Each organization runs its own server. Firstline's own server is a demo with seeded accounts only | `docs/features/organization-identity-plan.md` (D1), self-hosting docs | Firstline is a software supplier, not a host of patient records. Every mapping needs a "what you must do" column (D7). Kyle won't host records himself, and may help organizations choose a host (Q2) |
| F3 | The docs rules already forbid compliance or encryption claims the code doesn't back, and unbuilt features | `apps/docs/CLAUDE.md` (Voice, Numbers) | The public page comes last (Phase 5), after the assessment |
| F4 | Much is already built: see **What exists today** below | | The mapping starts from a real list, not a blank page |
| F5 | Records of who did what exist for profile changes, note edits, data exchange, prescription link attempts and FHIR API use. Opening a chart leaves no record | `user_profile_logs`, `note_edits`, `data_exchange_log`, `rx_order_access_attempts`, `fhir_api_usage` in `apps/web/db/baseline/schema.sql` | "Audit controls" is partly covered. A chart-access record is the largest missing piece and needs its own plan |
| F6 | Web sessions set no lifetime of their own (`session: { strategy: "jwt" }`), phone tokens last 30 days (`AUTH_TOKEN_EXPIRY`), and there is no sign-out after inactivity | `apps/web/lib/auth.ts`, `apps/web/lib/jwt-config.ts` | "Automatic logoff" is not covered today. Confirm the web lifetime in Phase 1 |
| F7 | Two-step sign-in is optional until `REQUIRE_2FA_LOGIN` is set | `self-hosting/security-checklist.mdx` | Already disclosed. The mapping says so plainly, and Q9 asks about the default |
| F8 | Every patient syncs to every staff phone | `leadership/data-and-privacy.mdx` | Already disclosed. It goes in the mapping under access control |
| F9 | On `main` since 23 Dec 2026: the site wording, `security.txt`, the three patient form fixes (`fix-intake-form`), two plan documents, and the npm dependency updates (`chore/dependency-updates`: Next.js 16.5.2 and 12 other direct packages, plus lockfile refreshes). Not there yet: two-factor recovery (ported on `feat/2fa-recovery-port`, waits for Kyle, Q37) and `feat/demo-intake-form` (built before the demo was reworked; not picked) | `git branch -r --no-merged origin/main` | The scans run again now that the dependency updates are on `main` (D3, Q12) |
| F10 | ASVS 5.0.0 (30 May 2025) keeps Levels 1 to 3. MASVS 2 dropped its levels; the testing guide now has profiles MAS-L1, MAS-L2 and MAS-R | owasp.org, mas.owasp.org | Say "ASVS 5.0 Level 1" and "MAS-L1 profile", never "MASVS L1" |
| F11 | The SRA Tool is for small and medium healthcare providers, and is a Windows app or a workbook | healthit.gov | It suits Firstline's customers, not Firstline (Options) |
| F12 | A stricter HIPAA Security Rule was proposed on 6 Jan 2025 and is not final. Reports give July 2027 as the target. It would make two-step sign-in and encryption at rest mandatory | Federal Register notice; target date from secondary reports, check before quoting | Map against today's rule, and note per row what the proposal would change |
| F13 | The repository is public; GitHub's secret scanning, push protection and Dependabot security updates are on | `gh api repos/kessenma/firstline-emr` | Findings live outside the repo until fixed (D2). Tasks here are worded neutrally |
| F14 | Encrypting the server's database and file storage on disk looks left to the host | not checked in full; confirm in Phase 1 | Goes in the "what you must do" column unless Phase 1 finds otherwise |

### What exists today

Read on `openemr`. Each row gets checked again in Phase 2 before it is published.

| Area | What Firstline does | Where |
| --- | --- | --- |
| Accounts | One account per person; an admin approves each sign-up and can deny it later | `users.authorized`, `apps/web/lib/dal.ts` |
| Roles | Doctor and Triage accounts, plus a separate admin list | `account_type`, `admins` |
| Chart access | A chart opens for the patient's care team and matching specialties; others are asked to join | `packages/shared/src/care-team`, `apps/web/lib/patient/chartAccessDb.ts` |
| Passwords | Stored hashed (bcrypt) | `bcryptjs` in the sign-up and reset routes |
| Two-step sign-in | Authenticator app and passkeys; authenticator secrets are encrypted (AES-256-GCM) | `apps/web/lib/totp.ts` |
| Admin sign-in | Optional single sign-on (Zitadel) | `apps/auth`, `app/api/oidc` |
| Phone storage | Encrypted database (SQLCipher). The key stays in the phone's secure storage, this device only, available only while unlocked | `apps/mobile/src/services/EncryptionKeyManager.ts` |
| Backups | Encrypted with a password (AES-256-GCM, PBKDF2 with 600,000 rounds) | `packages/shared/src/backup/encryption.ts` |
| In transit | HTTPS through the reverse proxy. Not end-to-end encrypted | self-hosting docs |
| Records of actions | Profile changes, note edits, data exchange, FHIR API use | F5 |
| Consent | Patient consents and staff agreements are stored with versions of the texts | `patient_consents`, `user_agreements`, `legal_document_versions` |
| Outside systems | The FHIR API is off until an admin registers a system, read-only, and rate-limited | `apps/web/lib/fhir/api/` |
| Updates | A deploy gate refuses migrations that drop or rewrite data | `apps/web/scripts/check-migrations.ts` |
| Secrets | Each install generates its own; the checklist covers rotation | `self-hosting/security-checklist.mdx` |

## Architecture decisions

**D1. Every claim names the standard, its version, the date and the commit.**
"Self-assessed against ASVS 5.0.0 Level 1 on 2027-01-20 at `abc1234`." Never "compliant",
"certified" or "secure" alone. Rejected: a badge or a short slogan. It can't be checked, and the
site already shows where that leads (F1).

**D2. Two documents, one public and one private.**
The public docs page says what is built and who is responsible for what. The private register
lists what was found, with severity, branch and status. An item moves to the public page only
when it is fixed, or when it is a limit an organization must know to use Firstline safely (as
`status-and-limits` does today).

**D3. Assess `main` once the feature branches Kyle picks are merged (Q12, Q15).**
Every result records the commit it was checked at. The scans of 20 Dec 2026 were a first look at
`445e2682`; they are run again on the merged `main`. A branch that lands after that triggers a
re-check of the rows it touches, not a second full assessment.

**D4. ASVS Level 1 first, then chosen Level 2 chapters.**
Level 1 is 70 requirements and gives the first claim. Then the Level 2 parts of V6 Authentication,
V7 Session Management, V8 Authorization, V14 Data Protection and V16 Security Logging, which
are where patient records are most at risk.

**D5. A HIPAA mapping instead of the SRA Tool.**
The mapping covers 45 CFR 164.312 (the technical safeguards) row by row. The administrative and
physical safeguards (164.308, 164.310) appear as one short "your organization" list.

**D6. Scanners report first, then block.**
Semgrep and the dependency audit run in CI without failing the build until the first sorting is
done. After that, a new high-severity result fails the check (Q10).

**D7. Every mapping row has three columns:** what Firstline does, what the organization must do,
and what isn't built. An empty "Firstline does" cell is allowed and is more useful than a vague one.

**D8. The assessment has an expiry.** Repeat it every six months or at each release that changes
sign-in, access or storage, whichever is first. The page shows the date.

## Documents this plan produces

| Document | Where | Public? | Phase |
| --- | --- | --- | --- |
| Site wording and `security.txt` | `apps/site` | Yes | 0 |
| Scan results and findings register | `~/ws/firstline-private/` on the Mac mini, no remote (Q4) | No | 1 onward |
| HIPAA technical safeguards mapping (and GDPR, per Q1) | draft beside this plan, then the docs page | Yes | 2, published in 5 |
| ASVS and MASVS result sheets | `docs/security/` (passes and not-applicable rows); open rows stay private | Partly | 3 |
| "Security and compliance" page | `apps/docs/content/docs/leadership/` | Yes | 5 |

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| A requirement fails and the fix is large | It stays in the private register. The public sheet names it only when it is a limit an organization must know (Q7) | 3 |
| A requirement depends on the host (TLS settings, disk encryption, firewall) | Mark "organization", link the security checklist, and check the checklist says it | 2, 3 |
| A requirement doesn't apply (no GraphQL, no file execution) | "Not applicable" with one line of reason, counted separately | 3 |
| The demo server differs from a self-hosted install | Assess the test install built from `main`, not the demo server | 1, 3 |
| A scanner flags test fixtures or made-up keys | Mark as false positive in the register with the reason; keep made-up values short (repo rule) | 1 |
| The site wording is fixed but old text lives on in search results or the App Store listing | Check the App Store description and the README in Phase 0 | 0 |
| A branch lands after the assessment (`feat/2fa-recovery`, `feat/demo-intake-form`, any fix) | Re-check only the rows it touches and update the date and commit on those rows | 3, 4 |
| The private register lives on one machine with no remote (Q4) | Include `~/ws/firstline-private/` in the Mac mini's backups; say so in the register's first lines | 1 |
| An organization asks "are you HIPAA compliant?" | The page answers it directly in its first lines, with the table from "What we can and can't say" | 5 |
| The proposed HIPAA rule becomes final | Re-read F12 rows; the mapping already notes what would change | later |

## Phases

### Phase 0: wording (touches only `apps/site` and `SECURITY.md`)

- [x] Replace the two HIPAA claims on the site with "Self-hosted: records stay on your server",
      linking to the limits page (Q3)
      (`AboutPageViewModel.ts`, `sections/StatisticsSection.tsx`, `animations/HipaaAnimation.tsx`).
      Done on `site-wording`, together with four lines that claimed end-to-end encryption or
      that no patient data leaves the server; the link goes to the data and privacy page.
- [ ] Set up mail forwarding for `security@firstline.care` to the address of Kyle's GitHub account
      at the domain's registrar, and send a test message through it (Q5, Q14).
- [x] Add `apps/site/public/.well-known/security.txt` (RFC 9116: two `Contact` lines, the mailbox
      and the GitHub private report link, plus `Expires` and `Policy` pointing at `SECURITY.md`),
      and check nginx serves it as text. Add the mailbox to `SECURITY.md`.
- [ ] Grep the README, the docs and the App Store description for the same claims.

**Done when:** `curl -s https://firstline.care/ | grep -i "hipaa compliant"` prints nothing, and
`/.well-known/security.txt` answers 200.

### Phase 1: baseline scans (on `main`, can start now)

- [ ] Run each tool once against `main` and the test install, from its Docker image: Semgrep
      (code), `pnpm audit` and Go's `govulncheck` (dependencies), a full-history secret scan, ZAP
      baseline and API scan signed in on the test install, MobSF on a release IPA and APK.
- [ ] Sort every result into the private register: real, false positive, or accepted, with a
      severity and an owner branch.
- [ ] Go through the open Dependabot alerts the same way, grouped by package. Framework updates
      go first, on one branch that is built and tried on the test install (Q13).
- [ ] Add a CI workflow: type checks and tests for `apps/web`, `packages/shared` and
      `apps/notifications-server`, plus Semgrep, report-only (D6).
- [ ] Confirm the facts marked "confirm in Phase 1" (F6, F14).

**Done when:** the register exists with every result sorted, and the CI workflow runs on a pull
request.

### Phase 2: the mapping

- [x] Write the HIPAA technical safeguards table: one row per item of 164.312 (access control
      with its four parts, audit controls, integrity, authentication, transmission security),
      three columns (D7), each "Firstline does" cell with a file path.
- [x] Add the short "your organization" list for 164.308 and 164.310.
- [x] Add a short "choosing where to host" note: what to ask a hosting company (a signed
      business associate agreement in the US, a data processing agreement and server location in
      the EU). Firstline doesn't host records itself (Q2).
- [ ] The same for GDPR Articles 25 and 32, right after (Q1).
- [x] Re-check every row of **What exists today** against `main`.

**Done when:** every row has a path or says "not built", and Kyle has read it.

### Phase 3: self-assessment

- [ ] ASVS 5.0.0 Level 1: all 70 requirements for `apps/web`, each marked pass, open,
      organization, or not applicable, with evidence (a path, a test, or a request and its answer).
- [ ] The Level 2 requirements of V6, V7, V8, V14 and V16 (D4).
- [ ] MASVS 2 with the MAS-L1 profile for the iPhone and Android builds.
- [ ] Open rows go to the register. Passes and not-applicable rows go to `docs/security/`.

**Done when:** every requirement has a status and evidence, and the counts add up to the totals
in the standard.

### Phase 4: fixes

- [ ] Work the register, most serious first, in small branches off `main`, one theme each.
      Expected themes: browser response headers, session lifetime and sign-out when idle, sign-in
      protections, dependency updates.
- [ ] Write separate plans for anything bigger. Expected: a record of chart access (F5).
- [ ] Re-check the affected ASVS rows after each merge.

**Done when:** no high-severity item is open, and each remaining item is either planned or
written up as a known limit.

### Phase 5: publish

- [ ] New docs page `leadership/security-and-compliance.mdx`: the claims table, the mapping, the
      assessment summary with date and commit, and links to the checklist and limits pages.
- [ ] Link it from the site, `SECURITY.md`, `data-and-privacy` and `status-and-limits`.
- [ ] Decide the site's final wording now that the mapping exists (Q3).
- [ ] `node apps/docs/scripts/code-refs.mjs` and the docs build.

**Done when:** the page is live, and every sentence on the site about security links to it.

### Phase 6: later, optional

- A prefilled SRA workbook (technical answers only) for organizations.
- A penetration test by a firm (Q8).
- If Firstline ever hosts for others: its own risk assessment, a business associate agreement
  and a data processing agreement. Not planned (Q2).

## Decisions from Kyle

Answered on the survey board, 15 Dec 2026.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | Which rules matter to the organizations? | Both: HIPAA mapping first, GDPR right after |
| Q2 | Will Firstline host real patient records? | Kyle will never host records on his own servers. He may help organizations choose a host. The page says self-hosted, and Phase 2 adds a "choosing where to host" note |
| Q3 | What replaces "HIPAA Compliant" on the site? | "Self-hosted: records stay on your server", linking to the limits page. HIPAA is mentioned once the mapping is published |
| Q4 | Where does the private findings list live? | A local folder on the Mac mini only |
| Q5 | Contact in `security.txt`? | A `security@firstline.care` mailbox as well as the GitHub link. Forwarding needs setting up at the registrar |
| Q6 | How far to take ASVS? | Level 1, plus the Level 2 parts of five chapters (D4) |
| Q7 | Publish open items? | Counts and passes. Open items are named only when they are limits an organization must know. The full list stays local |
| Q8 | A paid penetration test? | Not now. Revisit when an organization asks |
| Q9 | Two-step sign-in on by default for new installs? | Yes, with the 14-day grace period. Kyle wants passkeys encouraged over authenticator apps, and a way back in for people who replace a phone. That recovery work is on `feat/2fa-recovery`, so this item waits for it |
| Q10 | When do scanner results fail the build? | After the first sorting, for new high-severity results only |
| Q11 | Phase 0 before the `openemr` merge? | Wait for the merge. The merge is done (19 Dec 2026), so Phase 0 goes first |
| Q12 | Start the assessment now, or wait for the open feature branches? | Wait. Kyle wants as much as possible on `main` before the audit starts (20 Dec 2026). The scans of 20 Dec are a first look and are run again after the merges |
| Q13 | Framework updates first, and who merges? | Deploying to the live sites is fine: the app is still pre-production, so updates and pushes can be brisk (20 Dec 2026) |
| Q14 | Where does `security@firstline.care` forward to? | The email address of Kyle's GitHub account, set up at the registrar (20 Dec 2026) |
| Q15 | Which branches does this session merge into `main` before the audit? | `site-wording`, `fix-intake-form`, the dependency update branch and the two plan documents. Kyle also wants two-factor recovery: nobody was on it and none of it was on `main`, so it is being ported onto today's `main` on `feat/2fa-recovery-port` (23 Dec 2026) |

## Open questions

Board: `compliance` on the survey page.

| # | Question | Recommended default |
| --- | --- | --- |
| Q16 | May a note from one agent start a turn in another thread? | No: read at the next turn |
| Q17 | Merge the route checks branch (`fix/route-checks`) when it is checked? | It waits for Kyle's read |
| Q18 | The sign-in test tool routes: who may use them? | Administrators only, with the sign-in limit on tries |
| Q19 | Security questions on the invitation form: remove them? | Remove them and empty the stored answers |
| Q20 | How long should a sign-in last? | A server setting, starting at 12 hours and 30 minutes idle in the browser, 30 days on the phone |
| Q21 | Row-by-row result sheets: publish now or after the fixes? | After; totals only until then |
| Q22 | A question about the Android build settings file | Nothing changes until Kyle answers |
| Q23 | A phone logging change: build it on a branch now? | Branch now, merged with the next phone build |
| Q24 | Plain http to a server on a private network in release builds? | No: https only in release builds |
| Q25 | iPhone note dictation: may it fall back to Apple's servers? | On-device only |
| Q26 | A device pass for the phone check on an emulator? | Yes, when the Mac has at least 35 GB free |
| Q27 | Should a server backup require a passphrase? | Required |
| Q28 | Where does the disk-encryption guidance for hosts go? | A paragraph in the provision page plus a checklist line |
| Q29 | Which docs page is right about the iPhone app and self-hosted servers? | Correct the data and privacy page |
| Q30 | Record reads of chart parts before the mapping is published? | Yes, fix first |
| Q31 | List the daily update check on the page about what leaves the server? | Yes, one line, with the switch that turns it off |
| Q32 | What the public sheet says about a record of sign-ins | Held back until a related fix is in |
| Q33 | Delete routes and modules nothing uses? | Delete, on one branch |
| Q34 | Patient files in the browser cache for an hour: keep? | Keep for images and audio, written down as a choice |
| Q35 | Time limits for updates in `SECURITY.md`? | 7, 30 and 90 days by seriousness |
| Q36 | Should the server refuse `ws://` and `http://` service addresses in production? | Refuse |
| Q37 | Merge the two-factor recovery port? | It waits for Kyle |
| Q38 | Should the web image install from a lockfile? | Yes, on a branch, tried on the test install first |
| Q39 | What replaces the operator's command for a two-step reset? | The command stays as the last resort for now |
| Q40 | Keep the Dependabot settings file that groups weekly updates? | Keep it |
| Q41 | Which of the three fix branches (pull requests 47, 48, 49) may be merged? | Nothing merges until Kyle answers |
| Q42 | Upload size limits to start with? | Photos 25 MB, audio 100 MB, documents 50 MB, each a server setting |

## Rules for agents working on this

- The repository is public. Never commit a finding that isn't fixed: no file, no commit message,
  no pull request text. Use neutral wording ("add response headers") and put specifics in the
  private register.
- No sentence may use "compliant", "certified" or "secure" without the form in D1.
- Follow `apps/docs/CLAUDE.md`: describe what exists now, no unbuilt features, short and humble.
- Evidence means a path, a test or a request and its answer. "Looks fine" is not evidence.
- One phase per branch off `main`. Rebase before each phase.
- Scan the test install, never an organization's server. Active scans only on the test install.
- No long random-looking strings in tests or fixtures (secret scanners flag them).
- New edge cases go in the table above in the same change.

## Tracking

| Phase | Status |
| --- | --- |
| 0 Wording | On `main` and live (23 Dec 2026): the site says self-hosted, links to what leaves the server, and serves `security.txt` with the private report link. Still to do: the `security@` mailbox and its line in `security.txt` and `SECURITY.md` |
| 1 Baseline scans | Code, dependency and secret scans run and sorted twice: on `main` at `445e2682` (20 Dec 2026) and again at `f0cfafb6` (23 Dec 2026) after the dependency updates. A report-only CI workflow (`.github/workflows/checks.yml`: type check, `go vet`, Semgrep) is on `main` since 23 Dec beside the test workflow; it blocks nothing yet. Not run yet: ZAP on the test install and MobSF on the phone builds |
| 2 Mapping | Drafts written and checked on 23 Dec 2026 at `bf9d19c3`, in `docs/features/compliance/`: HIPAA 164.312 with the 164.308 and 164.310 list and a hosting note, GDPR (more articles than 25 and 32), and the table of what exists today re-checked. Kyle has not read them yet |
| 3 Self-assessment | First pass done on 23 Dec 2026 at `bf9d19c3`, by reading code: the web app and API (ASVS 5.0.0, 130 requirements) and the phone app (MASVS 2.1.0, MAS-L1 and MAS-P, 84 statuses). Totals are in `docs/security/README.md`. Row-by-row sheets are held back until the open items are fixed (Q21). Still to do: a device pass for the phone (Q26), and a re-check after the fix branches |
| 4 Fixes | not started |
| 5 Publish | not started |
| 6 Later | optional |

**Next task:** Kyle's answers on the Compliance board (Q16 to Q42), first of all which of the
fix branches to merge (Q41: draft pull requests 47 `fix/route-checks`, 48 `fix/small-items`,
49 `fix/uploads-and-files`). Two more branches are being built (`fix/response-headers`,
`fix/phone-logs`). Then: sign-in limits, the session plan, a device pass for the phone, ZAP,
the `security@` mailbox, and a re-check of the result sheets after the fixes.

## Sources

- ASVS 5.0.0: https://owasp.org/www-project-application-security-verification-standard/
- MASVS 2 and the MAS profiles: https://mas.owasp.org/news/2023/04/01/masvs-v200-release/
- SRA Tool v3.7: https://healthit.gov/privacy-security/security-risk-assessment-tool/
- HIPAA Security Rule, technical safeguards: 45 CFR 164.312
- Proposed HIPAA Security Rule update: Federal Register, 6 Jan 2025 (RIN 0945-AA22)
- `security.txt`: RFC 9116
