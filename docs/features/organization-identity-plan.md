# Plan: organization profile, logos, legal documents and patient-facing colors

Status lives in [Tracking](#tracking) at the bottom. Kyle's answers to the first round of
questions are in [Decisions from Kyle](#decisions-from-kyle) and are folded into the plan.

## Goal

Let each organization that runs Firstline set its own name, contact details, logo and legal
documents from the admin dashboard, without changing code. Patients should see the organization
they're dealing with, in the organization's colors, and agree to that organization's terms.

## Why this is needed

- The organization's identity is in code today. `BRAND_NAME` and `CONTACT_EMAIL`
  (`packages/shared/src/constants/brand.ts`) feed the legal copy, emails and footer. The contact
  address is still a placeholder (`TODO-SET-CONTACT-EMAIL@firstline.care`).
- The legal documents are TypeScript files: `packages/shared/src/legal-content/privacy-policy.ts`
  and `terms-of-service.ts`. Changing a word needs a build and an app release.
- The patient's registration terms and consent text are hard-coded strings in 8 languages
  (`.../intake-form/confirmation/confirmation-drawer-translations.ts`). They name "the non-profit
  organization Firstline", and 7 strings still say "MENA", an older organization name.
- A client who wants its own name today needs a fork (fajrmission.org runs a separate,
  client-branded repo).
- The docs roadmap already lists "boilerplate legal documents" and "an admin section to manage
  each organization's legal documents and consent text" (`apps/docs/content/docs/about/roadmap.mdx`).

## Outcome we want

- An admin opens **Organization** in the admin dashboard and sets: name, short name, address,
  contact email and phone, website, logo, and two colors.
- An admin starts from boilerplate legal documents, fills in the organization's details, edits
  the text, previews it and publishes it. Old versions stay on record.
- The published documents appear wherever the hard-coded ones appear today, on web and in the
  iPhone app, and the patient agreement appears on the intake form in the patient's language.
- When a patient or staff member agrees to a document, the server records which version they
  agreed to and when.
- Patient-facing pages (intake form, prescription page, video call page) show the organization's
  logo, name and colors.
- Each client runs its own server, all from the same code. The one shared iPhone app shows the
  organization of whichever server the staff member signs in to.

## Non-goals

- **Many organizations on one server.** One server serves one organization (D1, decided).
- Per-organization app icon or App Store name. There's one shared iPhone app for every client;
  it keeps the Firstline icon and name.
- Moving fajrmission.org onto this. Fajr stays on its own repo for now. Testing uses a dummy
  organization on a separate server.
- A base language other than English for legal documents (roadmap, D8).
- Changing the colors of the staff-facing web app or the iPhone app in the first pass (Phase 7).
  Done since: design-system plan Phase 9 (`docs/features/design-system/README.md`) applies
  the organization's colors to staff pages and the phone automatically.
- Legal advice. The boilerplate is a starting point that each organization must have reviewed.
- Editing the short in-app consent prompts (video call photo and transcription consent). They
  stay in code, translated, but use the organization name where they name one.
- Custom domains or email sender domains per organization (env config, as today).

---

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Every doc page and the roadmap assume one server per organization ("Everything runs on a server your organization controls"). There's no organization or tenant concept in the schema. | `apps/docs/content/docs/leadership/running-firstline.mdx`, `apps/web/db/schema/` | One organization per server (D1). A single-row profile table, no `org_id` columns. |
| F2 | Product name and organization name are the same constant today. | `packages/shared/src/constants/brand.ts` | Split them: `BRAND_NAME` stays "Firstline" (the product); the organization name comes from the database (D2). |
| F3 | Legal documents are typed JSON (`LegalDocument`: sections of paragraphs, lists and labeled lists), rendered by `LegalDocumentView.tsx` on web and `TermsDrawer.tsx` on mobile. | `packages/shared/src/legal-content/types.ts` | Keep this shape as the rendered format, so both renderers keep working (D5). |
| F4 | Legal docs appear in 4 places: login page links (`/auth/user-terms-of-service`, `/auth/user-privacy-policy`), the web signup drawer (`TermsAgreementDrawer.tsx`), the mobile signup drawer (`TermsDrawer.tsx`, bundled at build time), and the patient intake confirmation drawer. | `apps/web/app/auth/`, `apps/web/components/auth/signup/policy-and-terms/`, `apps/mobile/src/screens/signup/components/TermsDrawer.tsx`, `.../intake-form/confirmation/confirmation-content.tsx` | These are the call sites Phase 0 routes through one function. |
| F5 | Staff "I agree" is a client-side checkbox only. `agreedToTerms` lives in `SignupContext` and isn't sent to the signup API. | `apps/web/components/auth/signup/container/SignupContext.tsx`, `apps/web/app/api/auth/signup/` | Add a record of which version a staff member accepted (Phase 3). |
| F6 | The patient's four intake checkboxes aren't stored either. Nothing in the intake route or patient schema mentions consent. | `confirmation-content.tsx`, `apps/web/app/api/telegram-intake-form/[token]/route.ts` | Add `patient_consents` (Phase 4). Video calls already store photo consent per session (`videoCallSessions.photoConsentAt`), a good precedent. |
| F7 | The intake form supports 8 languages: English, Arabic, Farsi, Pashto, Turkish, Urdu, Spanish, French. | `.../intake-form/patient-form-translations.ts` (`LanguageString`) | Patient documents need a version per language (D8). |
| F8 | "Firstline" is written into translated patient strings: 23 times in the confirmation drawer translations, 8 in the intake about page, 6 in the post-registration Telegram message, 5 in the registration link message, 2 in prescription cancellation, 1 on the prescription page. "MENA" appears 10 times in the same files. | `confirmation-drawer-translations.ts`, `aboutPage/NewPatientTranslations.ts`, `utils/telegram/postRegistrationConfirmation.ts`, `utils/telegram/registrationLinkMessage.ts`, `lib/rx-cancellation.ts`, `rxQrCode/PatientRxView.tsx` | Replace with an `{org}` placeholder. Turkish attaches suffixes to the name (`Firstline'e`, `Firstline'tan`), which depend on how the name ends: reword those strings so the name stands alone (Phase 1). |
| F9 | The Go server's follow-up reminder says "the Firstline team" and signs as "Firstline Team". | `apps/notifications-server/cron.go` (`followUpText`, `followUpSenderName`) | Go reads the organization name from the database too (Phase 1). |
| F10 | The logo is a static file (`/assets/images/logo.svg`) or the `FirstlineMark` component. Patient-facing uses: intake about page and form, confirmation drawer, prescription page, chart export. Staff: `LoggedInNav`, `LoggedOutNav`. Mobile: `FirstlineMark` on 6 screens (Login, Signup, WaitingRoom, LoadingScreen, LoadingNavigator (since removed), MainNavigator). | `apps/web/components/`, `apps/mobile/src/` | One `<OrgLogo>` component per platform, falling back to the Firstline mark (Phases 2 and 6). |
| F11 | All uploads go through `storageService` (RustFS over S3). Keys are `{env}/{basePath}/{timestamp}-{file}`. Admin "Media Storage" groups keys by `STORAGE_CATEGORIES`. | `apps/web/lib/storage/storage-service.ts`, `packages/shared/src/admin/constants.ts` | Logos use the same service under a new `branding/` prefix and a new category (D10). |
| F12 | Reading a file needs a signed-in session (`/api/media/get-signed-url` calls `verifySessionFromRequest`), and presigned URLs last 1 hour. The login page, intake form and prescription pages have no session. | `apps/web/app/api/media/get-signed-url/route.ts` | Logos need a public, cacheable route of their own (D10). |
| F13 | `sharp` is already a web dependency (used for thumbnails). | `apps/web/package.json`, `apps/web/lib/storage/thumbnails.ts` | Re-encode and resize uploads server-side without a new dependency. |
| F14 | Web colors are shadcn-style HSL variables (`--primary`, `--accent`, ...) in `styles/globals.css`, mapped into Tailwind 4 with `@theme`. `.brand-*` and `.role-*` classes already override `--primary` / `--accent` per subtree. | `apps/web/styles/globals.css` | Organization colors can be a `<style>` that sets the same variables. No component changes where tokens are already used (D11). |
| F15 | Patient pages are almost all on tokens. The hard-coded colors left: the teal spotlight (`#359D98` in `app/telegram-patient/[token]/page.tsx`, `#66B5B7` default in `aboutPage/Spotlight.tsx`) and two `border-teal-500` spinners (`LoadinerSpinner.tsx`, `form-ui/LoadingState.tsx`). Prescription and call pages have none. | as listed | 4 small fixes before colors ship (Phase 5). |
| F16 | Patient routes (`telegram-patient`, `rx-order`, `call`) have no `layout.tsx`; their pages are client components. | `apps/web/app/` | Add a server `layout.tsx` to each to inject the organization's styles and metadata (Phases 2 and 5). |
| F17 | Mobile colors come from `createTheme(themeMode)` in `ThemeContext.tsx`, with no input from the server. | `apps/mobile/src/contexts/ThemeContext.tsx` | Mobile colors are possible later (`createTheme(mode, brand)`), but they're staff-facing, so Phase 7. |
| F18 | The admin dashboard has a registry: shared section ids and categories in `packages/shared/src/admin/constants.ts`, components in `sectionRegistry.ts`, View + ViewModel per section, routes under `app/api/admin/GET|POST/`. | `apps/web/components/adminDashboard/CLAUDE.md` | Two new sections under a new **Organization** category (D13). |
| F19 | `patient_intakes` already keeps history by inserting a new row per save, with `updatedBy`. | `apps/web/db/schema/patientIntake.ts`, `app/api/admin/GET/patient-intake/route.ts` | Same idea for legal versions: insert, never update a published row (D6). |
| F20 | Backups cover the tables in `CLINICAL_BACKUP_TABLES` and `FULL_MIGRATION_TABLES`, with column maps in `lib/backup/columnMaps.ts`. Media files aren't backed up (roadmap). | `packages/shared/src/admin/types.ts`, `apps/web/lib/backup/columnMaps.ts` | New tables must be added there. A logo is lost when a server is restored elsewhere; handle that (edge cases). |
| F21 | The staff bot work (branch `feat/staff-bot`) adds `staff_bot_settings.org_display_name` as a stopgap and reads it through `getOrgDisplayName()` in `apps/web/lib/staff-bot/settings.ts`. Its plan has a "Coordinating with the branding work" section. Its migrations go up to `0048`. | worktree `~/ws/firstline-emr-staff-bot` | That function moves to the organization profile (Phase 1). Don't hard-code a migration number in this plan; generate after rebasing. |
| F22 | The docs site must not describe unbuilt features. | `apps/docs/CLAUDE.md` | No `apps/docs` changes until the phase that ships each part. |

---

## Architecture decisions

**D1. One organization per server.**
The profile is a single row. Every server is one organization, as the docs, backups and the
"enter your server address" roadmap item already assume. Health data stays separated by server.

*Rejected for now:* many organizations in one database. It means an `org_id` on every table,
scoping every query and every PowerSync sync rule, per-organization backups and restores, and
per-organization admins. A missed `WHERE` would show one clinic's patients to another. If hosting
many small clients on one machine becomes the need, that's a separate plan. Decided (Q1): one
server per client, one shared iPhone app.

**D2. Product name and organization name are different things.**
`BRAND_NAME` ("Firstline") stays the product: passkey RP name, TOTP issuer, "Powered by
Firstline", the App Store app (one app for all clients). The organization name comes from the
profile and is what patients see: "Your registration was sent to {org}". Changing the TOTP issuer or passkey RP name would
confuse existing authenticator entries, so they don't change.

**D3. One way in: `apps/web/lib/org/`.**
`getOrgProfile()` returns the profile with defaults filled in, cached in-process for 60 s and
cleared on save. `getOrgDisplayName()` moves here from `lib/staff-bot/settings.ts`. Nothing else
reads the profile table or the brand constants for organization identity. The Go server reads
the same row for its own messages.

**D4. Four document kinds.** (Decided: these four, no others for now.)

| Kind | Who reads it | Where it shows | Languages |
| --- | --- | --- | --- |
| `staff_terms` | Staff | Signup (web and app), login page link | Base language |
| `staff_privacy` | Staff | Signup, login page link | Base language |
| `patient_agreement` | Patients | Intake form before submit (registration terms and the consent checkboxes) | Per language |
| `patient_privacy` | Patients | Link on the intake form and prescription page | Per language |

**D5. Admins write Markdown; the app stores and renders the existing `LegalDocument` shape.**
The editor is a text area with a live preview. Supported: `## Section`, paragraphs, `- ` lists,
and `- **Label:** text` for labeled lists (the three block types the renderers already know). On
save the server parses it into `LegalDocument` JSON and stores both. No HTML is ever stored or
rendered, so there's nothing to sanitize. Unsupported syntax is shown as plain text in the preview.

*Rejected:* a rich-text editor (stores HTML, needs sanitizing on two platforms, new dependency);
a form per section (hard to use for long documents).

**D6. Drafts and published versions.**
Each document has one draft and a list of published versions. Publishing copies the draft into a
new, immutable version with a version number, an effective date and who published it. Records of
agreement point at a version. A published version is never edited; fixing a typo means publishing
again.

**D7. Placeholders are filled in at publish time, not at display time.**
Templates use `{{org.name}}`, `{{org.address}}`, `{{org.email}}`, `{{org.phone}}`,
`{{org.website}}`, `{{effective_date}}`. Publishing stores the filled-in text, so what a patient
agreed to doesn't change later when the address changes. When profile fields that published
documents use change, the dashboard says which documents to publish again, with one button.

**D8. Patient documents have a version per language. English is the base.**
English is the base language for every organization in v1; choosing another base language is on
the roadmap. English must be published first. Other languages are optional. On the intake
form:

1. If the document is published in the patient's language, show it.
2. If not, show English with one line, in the patient's language, saying the document
   isn't available in their language yet.

When the English version changes, other languages are marked "Older than English" in the dashboard,
but stay in use until the admin publishes them again: they're text the organization approved,
which beats falling back to a language the patient may not read. (The video call code already
states the principle: "a prompt they cannot read is not consent".)

Built-in boilerplate ships in all 8 intake languages for the patient documents. Admins can
publish every language, but translations aren't checked by a native speaker, so the dashboard
says so:

- Each non-English boilerplate draft starts with a **Translation not checked** badge.
- Publishing a language with that badge asks for a confirmation: "This translation was
  generated, not checked by a native speaker. Patients agree to this text. Ask someone who reads
  {language} to check it." Buttons: **Publish anyway** / **Cancel**.
- The admin can tick **A native speaker checked this** on the draft, which clears the badge and
  is stored with the version (`translation_checked`, who, when).
- Patients see no badge or warning.
- Version history shows which published versions were checked.

**D9. Agreements are recorded.**
- `patient_consents`: one row per patient per document version, with language, which checkboxes
  were ticked, time, and the intake token used.
- `user_agreements`: one row per staff member per version accepted.
- When publishing a staff document, the admin chooses "small change" or "staff must agree again".
  The second shows a one-time prompt at next sign-in on web and in the app.

**D10. Logos live in RustFS under `branding/`, served through the web app.**
- Upload: one square image. The form suggests **a 1024 × 1024 PNG with a transparent
  background**. PNG, JPEG and WebP are accepted, up to 5 MB, at least 256 × 256. No SVG.
- A non-square upload is padded to a square with a transparent background (shown in the preview
  so the admin can upload a better one).
- The server re-encodes with `sharp` (drops metadata, rejects anything that isn't an image),
  keeps the original, and makes fixed sizes from it:
  - `512` (headers, login screens, chart export)
  - `192` (small headers, Telegram link previews)
  - `180` (Apple touch icon)
  - `64` (favicon)
- Where a wide logo would sit today (nav bar, intake header), the square logo shows with the
  organization name next to it. A separate wide logo is Phase 7.
- Serving: `GET /api/org/logo/{variant}?v={hash}`, public, no session. It looks up the current
  key in the profile and streams that object only, so it can't be used to read other keys.
  `Cache-Control: public, max-age=31536000, immutable`; the `v` hash changes on each upload.
- New storage category `branding` (prefix `branding/`) so Media Storage shows it.

*Rejected:* presigned URLs (need a session, expire after an hour, break caching); a public-read
bucket policy on `branding/` (RustFS supports this, but every install would need the policy set
and the storage hostname exposed to patients, and the URL would change if storage moves).

**D11. Colors: two picks, the rest computed.**
- The admin picks a **primary** color (buttons, links, headings) and a **secondary** color
  (highlights, the spotlight, progress). Hex, with a color wheel (`react-colorful`, about 3 KB,
  no dependencies), a hex field, and up to five suggestions taken from the uploaded logo
  (`sharp` stats).
- The server derives the variables the app already uses: `--primary`, `--primary-foreground`,
  `--accent`, `--accent-foreground`, `--ring`, for light and dark mode. Since design-system
  Phase 9 the shared `orgTheme()` derives them instead (`--primary`, `--primary-hover`,
  `--primary-text`, `--ring`, `--brand-accent`; never `--accent`, so hover and selected stay
  grey), with contrast floors in both modes.
- Text on a brand color is black or white, whichever contrasts more: admins don't pick it.
- Warnings, not blocks: below 3:1 against the page background (WCAG for UI elements) the editor
  says so and suggests a darker or lighter shade.
- Applied with a `<style>` from a server `layout.tsx` on patient routes first (`telegram-patient`,
  `rx-order/patient`, `rx-order/pharmacy`, `call`). Staff pages keep Firstline colors until
  Phase 7. Since design-system Phase 9: staff pages (the root layout) and the phone use the
  colors whenever an admin set one, with no switch (Kyle, Q9); patient pages keep their switch.

**D12. One shared iPhone app; it reads the profile from whichever server it's pointed at.**
All clients use the same App Store app. `GET /api/org/profile` (no session) returns name, short
name, colors, logo URLs with hashes, and the current version ids of the staff documents. The
app fetches it once the server address is known, caches it **per server address**, and shows
the logo on Login, Signup, Waiting Room and the loading screens. Before a server is chosen, the
app shows Firstline. The signup drawer fetches the staff documents from the server, with the
bundled text as the offline fallback. No PowerSync tables, so no sync rule or mobile schema
changes.

This depends on the roadmap item "each organization enters its own server address when signing
in". Today the server can be changed in Settings (Custom URL) and with launch arguments in dev
builds (`cbcfa8b`). Phase 6 works with what exists; the sign-in server picker is its own work.

**D13. Two admin sections, web first.**
New category `organization` ("Organization") with:
- **Organization profile**: name, short name, address, email, phone, website, logo, colors.
- **Legal documents**: the four documents, their languages, drafts and versions.
Any admin can edit. Every save records who and when. The mobile admin dashboard gets them later
(Phase 7).

**D14. Phase 0 changes nothing visible.**
It adds the seams (`getOrgProfile()`, `getPublishedLegalDocument()`, `<OrgLogo>`) returning
exactly today's values, and moves every call site onto them. Later phases change what the seams
return.

---

## Data model

All in `apps/web/db/schema/organization.ts`. Generate migrations with `pnpm db:generate` after
rebasing; never write them by hand.

**`organization_profile`** (one row; enforced with a fixed primary key `id = 1`)

| Column | Notes |
| --- | --- |
| `id` smallint PK, check `id = 1` | Single row |
| `name` varchar(200) | "Fajr Mission". Null until set: falls back to `BRAND_NAME` |
| `short_name` varchar(40) | For tight places (Telegram, mobile header) |
| `legal_name` varchar(200) | Optional, for legal documents if different from `name` |
| `address` text | Multi-line |
| `contact_email`, `contact_phone`, `website` | Shown in documents and page footers |
| `logo_original_key`, `logo_keys` jsonb | Object keys under `branding/`: the original and `{ "512": …, "192": …, "180": …, "64": … }` |
| `logo_hash` varchar(16) | Cache-busting value for logo URLs |
| `primary_color`, `secondary_color` varchar(7) | `#RRGGBB`; null means Firstline defaults |
| `brand_patient_pages` boolean default false | Colors on patient pages (Phase 5) |
| `show_powered_by` boolean default true | Small "Powered by Firstline" footer link on patient pages; admin can hide it |
| `updated_by` uuid → users, `updated_at` | |

**`legal_documents`** (one row per kind and language)

| Column | Notes |
| --- | --- |
| `id` uuid PK | |
| `kind` enum `staff_terms`, `staff_privacy`, `patient_agreement`, `patient_privacy` | |
| `language` varchar(20) | Unique together with `kind` |
| `draft_markdown` text | The editor's content |
| `template_id` varchar(60) | Which boilerplate it started from, e.g. `patient_agreement@2026-12` |
| `translation_checked_by` uuid → users, `translation_checked_at` | Non-English only; null means not checked (D8) |
| `current_version_id` uuid → `legal_document_versions` | Null until first publish |
| `updated_by`, `updated_at` | |

**`legal_document_versions`** (immutable)

| Column | Notes |
| --- | --- |
| `id` uuid PK | |
| `document_id` uuid → `legal_documents` | |
| `version` integer | 1, 2, 3 per document |
| `markdown` text | Filled-in source (D7) |
| `content` jsonb | `LegalDocument` shape (D5) |
| `checkboxes` jsonb | For `patient_agreement`: the consent lines, e.g. `[{key:"declare_true", text:"…", required:true}]` |
| `requires_reacceptance` boolean | Staff documents only (D9) |
| `translation_checked` boolean | Copied from the draft at publish time (D8) |
| `effective_at`, `published_by`, `published_at` | |

**`patient_consents`**

| Column | Notes |
| --- | --- |
| `id` uuid PK | |
| `patient_id` uuid → patients, on delete cascade | |
| `version_id` uuid → `legal_document_versions` | |
| `language` varchar(20) | Language shown, which may differ from the patient's (D8 step 2) |
| `checked` jsonb | Keys ticked |
| `intake_token_id` | Which intake link was used |
| `accepted_at` | |

**`user_agreements`**: `id`, `user_id` → users (cascade), `version_id`, `accepted_at`, `platform`
(`web` / `ios` / `android`).

**Side lists each new table must be checked against**

- [ ] `packages/shared/src/admin/types.ts`: `organization_profile`, `legal_documents`,
      `legal_document_versions`, `user_agreements` in `FULL_MIGRATION_TABLES`;
      `patient_consents` in `CLINICAL_BACKUP_TABLES`.
- [ ] `apps/web/lib/backup/columnMaps.ts`: column maps for all five.
- [ ] Baseline: `pnpm db:baseline`, and CI's `db:baseline:check` passes.
- [ ] Delete patient / Clear Test Data: `patient_consents` goes with the patient (cascade); check
      the clear-test-data route doesn't list tables by hand.
- [ ] `apps/web/scripts/seed-demo.ts`: a demo profile, a logo, and published documents.
- [ ] PowerSync: none of these tables sync (D12). Leave `sync-rules.yaml` alone.
- [ ] `STORAGE_CATEGORIES`: add `branding`.

---

## Flows

**Patient intake with the organization's agreement**

```
Patient opens /telegram-patient/{token}
  → server layout.tsx: getOrgProfile() → <style> colors, <title>{org}</title>, favicon
  → form in patient's language → confirmation drawer
  → GET /api/org/legal/patient_agreement?lang=Arabic
      → Arabic version if published, else English + "not available in Arabic" line
  → patient ticks each checkbox from version.checkboxes
  → POST /api/telegram-intake-form/{token} with { versionId, language, checked[] }
      → validate: versionId is a published patient_agreement version (not necessarily the latest:
        the admin may have published while the form was open), all required keys checked
      → save patient as today + insert patient_consents
  → thank-you message on Telegram: "…sent to {org}"
```

**Publishing a document**

```
Admin edits draft (Markdown) → live preview (parsed client-side with the same parser)
  → Publish → server: fill placeholders (D7) → parse → insert version → set current_version_id
  → staff_* with "must agree again": next sign-in shows the agreement prompt
  → patient_*: other languages flagged "Older than English" if this is the English version
```

**Logo upload**

```
Admin picks a file → POST /api/admin/POST/org-logo (multipart)
  → size/type check → sharp: decode, strip metadata, make logo / mark / favicon
  → storageService.upload() each under branding/ → update profile keys + logo_hash
  → old objects deleted after the profile row is saved
  → web pages pick up the new hash within the 60 s cache; the app on next profile fetch
```

---

## Admin and user experience

**Organization profile** (web admin)

- Name, short name, legal name, address, email, phone, website.
- Logo: drop zone with "Best: a 1024 × 1024 PNG with a transparent background", preview on light
  and dark backgrounds and at favicon size, "Remove".
- Colors (Phase 5): two swatches with a color wheel and hex field, suggestions from the logo,
  contrast warnings, and a live preview of the intake form header, a button and the
  prescription page card. A "Use on patient pages" switch, off until the admin turns it on.
- After saving fields used by published documents: "3 published documents use your address.
  Publish them again?"
- Footer on patient pages: organization email and phone (not the address, which stays in the
  documents), and "Powered by Firstline" unless hidden.

**Legal documents** (web admin)

- A list: four documents, each with a status per language (Not started / Draft / Published v3 /
  Older than English), plus a **Translation not checked** badge where it applies (D8).
- First visit: "Start from boilerplate" fills the draft from the template with the profile filled
  in. A banner on every document: "This is a starting point, not legal advice. Have it reviewed
  for your organization and country."
- Editor: Markdown on the left, preview on the right (patient documents preview in the intake
  drawer frame). For the patient agreement, an editable list of consent checkboxes (text,
  required or optional, add, remove, reorder), at least one required. The boilerplate starts with
  today's four: information is true, requesting services, agree to the terms, Telegram/SMS
  contact.
- Publish dialog: effective date, and for staff documents "Small change" / "Staff must agree again".
- Version history: read-only views of old versions, who published them, and how many patients or
  staff agreed to each.

**What it deliberately can't do**: delete a published version, edit a published version, change
the 8 intake languages, use a base language other than English, upload SVG, edit the video call
consent prompts, change the app icon.

**Staff**: links on the login page and the signup drawers show the published documents. After a
"must agree again" publish, one screen at next sign-in: the document and "I agree".

**Patients**: the organization's logo, name and (once switched on) colors on the intake form,
prescription page and call page; the organization's agreement in their language, or the base
language with a note.

---

## Edge cases

**Identity and fallbacks**

| Case | Handling | Phase |
| --- | --- | --- |
| Fresh install, no profile yet | Everything falls back to today's values: "Firstline", Firstline mark, current documents | 0 |
| Name set, no logo | Firstline mark with the organization name next to it | 2 |
| Very long organization name | `short_name` in tight spots; truncation with full name in `title` | 1 |
| Turkish (and other) suffixes on the name | Reword strings so the name stands alone, e.g. "Kaydınız şu kuruluşa gönderildi: {org}" | 1 |
| RTL languages (Arabic, Farsi, Pashto, Urdu) with a Latin organization name | Wrap the name in `<bdi>` on web; check the Telegram texts render the right way | 1 |
| Staff bot already stores `org_display_name` | `getOrgDisplayName()` reads the profile first, then the old column; the column is dropped one release later | 1 |

**Logos and storage**

| Case | Handling | Phase |
| --- | --- | --- |
| Upload isn't really an image, or is huge | `sharp` decode fails → 400; 5 MB limit before decode; pixel limit in `sharp` | 2 |
| SVG | Not accepted; the error suggests exporting a PNG | 2 |
| Not square, or smaller than 256 px | Padded to square / rejected with the recommended size | 2 |
| Transparent logo on dark mode | Preview on both backgrounds; optional dark-background logo is Phase 7 | 2 |
| Server restored on new hardware without media | Profile points at missing keys: the logo route returns the Firstline mark, the profile section shows "Logo missing, upload again" | 2 |
| Object storage down | Logo route falls back to the Firstline mark with a short cache time | 2 |
| Old logo cached in browsers and the app | URLs carry `?v=hash`; a new upload changes the hash | 2 |

**Legal documents**

| Case | Handling | Phase |
| --- | --- | --- |
| Admin publishes while a patient has the form open | The intake route accepts any published version of that document, and records the one shown | 4 |
| Address changes after publishing | Published text doesn't change (D7); the dashboard offers to publish again | 3 |
| Patient's language not published | Base language with a one-line note in the patient's language (D8) | 4 |
| English version updated, translations not | Translations stay in use, marked "Older than English" (D8) | 4 |
| Admin publishes an unchecked translation | Allowed after the confirmation; the version is stored as not checked (D8) | 4 |
| Markdown the parser doesn't know (tables, links, images) | Shown as plain text in preview and output; a hint lists what's supported | 3 |
| Admin empties a required checkbox list | Publish blocked: the patient agreement needs at least one required checkbox | 4 |
| Staff member on an old app build with bundled terms | Signup still sends the version id it showed; the server records "bundled" if none | 6 |
| Patient deleted | Their `patient_consents` rows go with them (cascade) | 4 |
| Two admins edit the same draft | Last save wins, with "edited by X at 14:02" shown before saving if it changed since loading | 3 |

**Colors**

| Case | Handling | Phase |
| --- | --- | --- |
| Low-contrast pick (yellow on white) | Warning and a suggested shade; allowed after confirming | 5 |
| Dark mode | Derived dark values (lightness adjusted until contrast passes) | 5 |
| Colors set but switch off | Nothing changes for patients; preview still works | 5 |
| Hard-coded teal on patient pages | Moved to `--accent` (F15) | 5 |

**Mobile**

| Case | Handling | Phase |
| --- | --- | --- |
| App still points at the default server | Shows Firstline's own profile (the default server's) | 6 |
| Offline at launch | Cached profile and logo for that server; first launch with no cache shows the Firstline mark | 6 |
| Server switched in Settings | Show the cached profile for the new server if there is one, then fetch again; never show one client's logo on another client's server | 6 |
| Older server without `/api/org/profile` (404) | Firstline mark and bundled terms | 6 |
| iOS moves the app's document directory on updates | The cache stores the logo's file name only; the path is rebuilt at launch | 6 |
| Signup agreement is recorded in the background; the check right after sign-in could ask again | The app remembers the version ids agreed to on this device this session and skips them | 6 |
| Offline, or the agreement can't be saved for lack of a connection | Fail open: no prompt, or the prompt closes; it asks again at the next sign-in | 6 |

---

## Phases

Each phase leaves `main` working. Phases 0–2 can merge without anyone noticing until an admin
fills in the profile.

### Phase 0: Seams, no behaviour change

- [x] `apps/web/lib/org/index.ts`: `getOrgProfile()` returning today's constants (no table yet),
      `getOrgDisplayName()`.
- [x] `apps/web/lib/org/legal.ts`: `getPublishedLegalDocument(kind, language)` returning today's
      `privacyPolicy` / `termsOfService`, and the current patient strings for `patient_agreement`.
- [x] Move the 4 call sites in F4 onto it.
- [x] `apps/web/components/org/OrgLogo.tsx` rendering today's logo; replace direct
      `logo.svg` / `FirstlineMark` uses on the pages in F10 (web only).
- [x] Replace `BRAND_NAME` where it means the organization (emails, footer, legal copy) with
      `getOrgDisplayName()`; leave the product uses (D2).

**Done when:** types check (`pnpm --filter web check-types`), and the login page, signup drawer,
intake form, prescription page and chart export look exactly as before.

### Phase 1: Organization profile

- [x] Schema `organization_profile` + migration + baseline + backup lists.
- [x] `getOrgProfile()` reads the row with the 60 s cache; falls back per field.
- [x] Shared: `organization` category and `organization-profile` section id in
      `packages/shared/src/admin/constants.ts`.
- [x] Section `sections/organization/OrganizationProfileView.tsx` (View + ViewModel), routes
      `app/api/admin/GET/org-profile`, `app/api/admin/POST/org-profile`.
- [x] Replace "Firstline" / "MENA" with `{org}` in the files in F8, all 8 languages; reword
      Turkish suffix cases.
- [x] Go: the follow-up endpoint returns `orgName` and `followUpMessage(orgName)` uses it (the Go
      server doesn't read the database). `followUpSenderName` stays as is.
- [ ] Move `getOrgDisplayName()` from `lib/staff-bot/settings.ts` (if the staff bot has merged).
      Not yet: the staff bot hasn't merged. `lib/org/profile.ts` has `getOrgDisplayName()` ready.
- [x] Page `<title>` and icons from the profile (`generateMetadata`). Open Graph title not done.

**Done when:** with the name set to "Test Clinic" on the demo data, the intake form, Telegram
thank-you message, follow-up reminder and prescription page say "Test Clinic" in English, Arabic
and Turkish, and a fresh database still says "Firstline".

### Phase 2: Logos

- [x] `branding` storage category.
- [x] Upload route with `sharp` processing: square check/padding, 512/192/180/64 sizes (D10);
      delete replaced objects.
- [x] Public `GET /api/org/logo/[size]` with fallback and cache headers.
- [x] Public `GET /api/org/profile` (D12).
- [x] `<OrgLogo>` uses the uploaded logo; favicon and apple-icon from the profile on patient routes.
- [x] Server `layout.tsx` for `telegram-patient`, `rx-order`, `call` (F16).
- [x] Chart export PDF uses the logo.

**Done when:** after an upload, the logo shows on the login page, intake form, prescription page,
call page and chart export without signing in, the response has the immutable cache header, and
deleting the object from storage makes the pages fall back to the Firstline mark.

### Phase 3: Legal documents for staff

- [x] Tables `legal_documents`, `legal_document_versions`, `user_agreements` + backup lists.
- [x] `packages/shared/src/legal-content/markdown.ts`: Markdown subset → `LegalDocument`, with
      `bun test` cases for each block type and unknown syntax.
- [x] Boilerplate templates in `packages/shared/src/legal-content/templates/` for `staff_terms`
      and `staff_privacy`, written from today's documents with placeholders.
- [x] Section `sections/organization/LegalDocumentsView.tsx`: list, editor with preview, publish
      dialog, history.
- [x] `getPublishedLegalDocument()` reads published versions; falls back to the built-in text.
- [x] Signup (web) sends the version ids shown; the signup API writes `user_agreements`.
- [x] "Must agree again" prompt on web sign-in.
- [x] Docs: `apps/docs/content/docs/admin/` page for the new sections; roadmap rows updated.

**Done when:** an admin starts from boilerplate, publishes, and the login page link and signup
drawer show the new text; a new staff signup creates a `user_agreements` row for both versions;
publishing with "must agree again" shows the prompt once.

### Phase 4: Patient agreement and privacy notice

- [x] Templates for `patient_agreement` and `patient_privacy` in English, translated into the
      other 7 languages and marked not checked (D8).
- [x] Editor: per-language tabs, checkbox list, "Older than English" flags, "Translation not
      checked" badge, publish confirmation, "A native speaker checked this" tick.
- [x] Confirmation drawer renders the published version and its checkboxes; language fallback
      line (D8).
- [x] `patient_consents` table + intake route validation and insert.
- [x] Patient privacy link on the intake form and prescription page.
- [x] Chart: a small "Agreed to Patient agreement v3 (Arabic), 12 Dec 2026" line in patient info.
- [x] Docs: patient and admin pages.

**Done when:** on the demo data, an Arabic intake shows the Arabic agreement, submitting records a
consent row with the version and the ticked keys, a French intake without a French version shows
English with the French note, and the old hard-coded strings are deleted.

### Phase 5: Patient-facing colors

- [x] Fix the 4 hard-coded colors (F15).
- [x] `packages/shared/src/theme/brand.ts`: hex → HSL variables, foreground choice, contrast ratio,
      dark-mode adjustment; `bun test` for known pairs.
- [x] Color controls in the profile section (native color input plus hex field, no new
      dependency), suggestions from the logo, preview.
- [x] `<OrgBrandStyle>` in the patient layouts when `brand_patient_pages` is on.

**Done when:** with a dark red primary and gold secondary switched on, the intake form, prescription
page and call page use them in light and dark mode; staff pages don't change; a yellow primary
shows the contrast warning.

### Phase 6: iPhone app

- [x] Fetch `/api/org/profile` and cache it per server address; handle 404 from older servers.
- [x] `OrgLogo` on the 6 screens in F10.
- [x] `TermsDrawer` fetches staff documents, bundled fallback; signup sends version ids.
- [x] "Must agree again" screen after sign-in.

**Done when:** on the simulator pointed at the dummy organization's server, the login screen shows
its logo, signup shows its published terms and records the agreement, and in airplane mode the
cached logo still shows; switching to a second server (local, plain Firstline) shows the Firstline
mark, and switching back shows the dummy organization's logo again.

### Phase 7: Later (being explored)

- Staff web colors, then mobile colors (`createTheme(mode, brand)`). Built: design-system Phase 9.
- A base language other than English for legal documents (on the docs roadmap).
- A wide logo for nav bars and headers. Built: design-system Phase 9 (sign-in header).
- Mobile admin dashboard sections.
- Dark-background logo variant. Built: design-system Phase 9.
- Machine-translated first drafts of patient documents (the translation service only does
  Arabic ↔ English today).
- Branding/logo files included when media backups land (roadmap).

---

## Decisions from Kyle

First round, all answered. Kept here for the reasoning; the plan above already follows them.

| # | Question | Decision |
| --- | --- | --- |
| Q1 | One server per organization, or several sharing one server? | One server per client, many clients on **one shared iPhone app** (D1, D12) |
| Q2 | Which documents? | The four in D4. No others for now |
| Q3 | Which laws should the boilerplate aim at? | None in particular: plain language, no compliance claims, "have it reviewed" banner. Organizations adapt it themselves |
| Q4 | Base language? | English for everyone in v1. Other base languages go on the docs roadmap (D8) |
| Q5 | Who reviews patient-document translations? | Ship all 8 languages; admins can publish them, with a clear "not checked" badge and a confirmation (D8) |
| Q6 | Must staff agree again when terms change? | Admin chooses per publish (D9) |
| Q7 | SVG logos? | No. Suggest a 1024 × 1024 PNG; the server makes the other sizes (D10) |
| Q8 | "Powered by Firstline" on patient pages? | Small footer link, on by default, admin can hide it |
| Q9 | Two colors enough? | Yes |
| Q10 | Move fajrmission.org onto this? | No, Fajr stays separate for now. Kyle tests with a dummy organization on a separate server |
| Q11 | Address in page footers? | Email and phone in the footer; address only in the documents |
| Q12 | Patient checkboxes editable? | Editable, at least one required |

## Open questions

None blocking. Before Phase 4: who translates the boilerplate into the 7 other languages (default:
an AI translation of the English text by the agent doing Phase 4, marked not checked).

## Rules for agents working on this

- Read root `CLAUDE.md`, `AGENTS.md`, and the area guide for whatever you touch
  (`apps/web/components/adminDashboard/CLAUDE.md`, `apps/mobile/src/screens/admin/CLAUDE.md`,
  `apps/docs/CLAUDE.md`).
- pnpm only. Conventional Commits. Generate migrations (`pnpm db:generate` in `apps/web`), make
  sure they're in `_journal.json`, and regenerate the baseline.
- One phase per branch or PR. Don't start a phase before the previous one's "Done when" holds.
- Read the organization through `lib/org/` only. Don't import `BRAND_NAME` for anything a patient
  sees as "who is treating me".
- No HTML in legal documents, ever (D5).
- Never update a row in `legal_document_versions`.
- `apps/docs` changes only in the phase that ships the feature; run
  `node apps/docs/scripts/code-refs.mjs` after moving or renaming files the docs quote.
- Add new edge cases to the tables above in the same PR.

## Coordinating with the staff bot work

- The staff bot (branch `feat/staff-bot`) reads the organization name through
  `getOrgDisplayName()` in `apps/web/lib/staff-bot/settings.ts`, from
  `staff_bot_settings.org_display_name`. Phase 1 moves the function to `lib/org/` and makes it read
  the profile first. Drop the old column one release later.
- If the staff bot merges first, rebase and generate this plan's migrations after its `0048`.
- Bot copy takes the name as a parameter already; don't hard-code it here either.

## Tracking

| Phase | Status | Notes |
| --- | --- | --- |
| 0 Seams | Done | Branch `feat/org-identity` |
| 1 Organization profile | Done | Staff-bot accessor move waits for that branch |
| 2 Logos | Done | |
| 3 Staff legal documents | Done | |
| 4 Patient agreement | Done | Translations of the boilerplate are marked not checked |
| 5 Patient-facing colors | Done | |
| 6 iPhone app | Built, not yet tried on a device | Needs an app release |
| 7 Later | Being explored | |

Checks and the manual test list: [organization-identity-testing.md](./organization-identity-testing.md).

**Next task:** Kyle tests from the testing checklist on two servers, then merge.
