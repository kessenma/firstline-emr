# Changelog

What changes in each Firstline release, newest first. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and server releases use
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

How to add a line:

- One line per change people notice, under `[Unreleased]`, in one of these groups: `Added`,
  `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`, or `Upgrade notes` (steps for IT).
- Start the line with who it is for and where: `- [staff] [phone, web] Notes keep your draft.`
  Who: `staff`, `admins` or `it`. Where: `web`, `phone`, `server`. Upgrade notes have no tags.
- Never type a version or a date. `scripts/release/changelog.ts stamp` writes them at a release.
- `bun scripts/release/changelog.ts check` tells you what is wrong with the file.

## [Unreleased]

### Added

- [staff] [web] A What's new page in the side menu, with a dot until you've read it.
- [staff] [phone] Start here names the short case, drips, paper pages and a mission's anesthesia settings.
- [staff] [phone] A short anesthesia record for work outside an operation.
- [admins] [web] A mission's Drugs page shows what the anesthesia records say was used and what was asked for.
- [staff] [web] Drugs on this mission: a sheet the mission's anesthesia team keeps (on site, needed, notes), with a history under each row.
- [staff] [web] Drugs on this mission: a number or a note for what is on site and what is needed, and which rows are short.
- [staff] [web] Drugs on this mission: pick needed drugs from lists, and print the list.
- [staff] [web] Ask the clinic: a link for local staff to report which drugs are on site.
- [admins] [web] Medical Orders can be narrowed to one mission, and say what that mission's drugs sheet holds for a medicine of the same name.
- [staff] [phone] A mission's anesthesia settings can be set on the phone.
- [staff] [phone] Drugs on this mission on the phone, offline too.
- [staff] [phone] The assessment before anesthesia can be written on the phone, also without a connection.
- [admins] [web] An admin can let anesthesia leads change the drug list and the case templates; every change is kept with who and when (beta).
- [staff] [web] Ask for anesthesia from a chart, now or later; open requests show on the Theatre list (beta).
- [staff] [phone] Ask for anesthesia from a chart; take a request from the Theatre list (beta).
- [admins] [web] A mission's anesthesia lead can open and change that mission's Anesthesia settings (beta).
- [staff] [web, phone] Backup codes for two-step sign-in, for when your phone is lost.
- [staff] [phone] Signing out asks whether to keep or remove this phone's patient data.
- [staff] [phone] The Stanford Emergency Manual comes with the app and opens offline.
- [staff] [phone] The Emergency manual opens from the top of an open anesthesia case.
- [staff] [phone] Profile shows the app's version and build.
- [staff] [phone] Before refused anesthesia record changes are discarded, the phone offers to share a copy of them.
- [admins] [web] Admins can sign a person out of their phones, their browsers or both.
- [admins] [web, phone] Phone Builds shows which app build each phone runs and how many are older than the minimum.
- [staff] [phone] A phone on a build older than the server's minimum shows "Update Firstline" and stops syncing until it is updated; its data stays on the phone.
- [admins] [web] Privacy Settings: block screenshots on phones and choose how much push notices say.
- [admins] [web] Pick each form's month names in date fields (Levantine and Iraqi, Algerian and Tunisian, or Moroccan Arabic, Afghan Dari, or numbers only); whoever fills in the form can switch.
- [admins] [web] A Chart Access Record lists who opened which chart.
- [admins] [web] An Appearance section for your logo and colors, used on staff pages and the phone.
- [admins] [web] Server Setup shows the server's version number.
- [admins] [web] A mission can have a surgical lead, shown beside the anesthesia lead wherever the mission's people are listed.
- [staff] [phone] Anesthesia and surgical leads are labelled wherever a mission's people are listed.
- [staff] [web] An open anesthesia case shows the assessment's key facts (beta).
- [staff] [web] The chart's Medications lists what was given in theatre (beta).
- [staff] [web] A procedure note can be filled from the case.
- [staff] [web] The Theatre list shows anesthesia facts on running cases (beta).
- [staff] [phone] An open anesthesia case shows the assessment's key facts (beta).
- [staff] [phone] The chart's Medications lists what was given in theatre (beta).
- [staff] [phone] A procedure note can be filled from the case.
- [staff] [web] The anesthesia record on the chart and its printed page show drips, where the patient went, and paper pages (beta).
- [staff] [phone] The Theatre list shows anesthesia facts on running cases (beta).
- [staff] [phone] Drips: start, change the rate, stop, and type the total (beta).
- [staff] [phone] After a case: where the patient went and who took over (beta).
- [staff] [phone] A photo of a paper anesthesia record can be attached to a case (in review).
- [staff] [phone] The anesthesia page view shows drips (in review).
- [staff] [phone] Triage can give "Triage: cleared", or take it back, on the phone; it needs a connection (in review).

### Changed

- [staff] [phone] The anesthesia assessment's fasting times are picked on the phone's date and time wheels in place of typed fields.
- [staff] [web, phone] The anesthesia record is marked "In review" in place of "Beta".
- [staff] [phone] An anesthesia case started from a chart takes the mission the patient is planned on; with none or several, the form asks which.
- [it] [server] A new anesthesia case keeps the mission it names only when the patient has a case on that mission or the person who starts it is on it.
- [staff] [web, phone] A mission's "Anesthesia lead" and "Surgical lead" are now "Head of anesthesia" and "Head of surgery".
- [staff] [web, phone] Signing out ends your session on the server.
- [staff] [phone] A clinician's phone holds only the charts that clinician may open.
- [staff] [web, phone] Wrong passwords and codes count toward one limit per account, with waits that grow.
- [staff] [web, phone] Changes to your account type or specialties go to an admin for approval.
- [staff] [web, phone] Staff screens say "clinician" where they said "doctor".
- [it] [server] Stored files are encrypted and are read only through the app.

### Fixed

- [staff] [phone, web] A drip that was never stopped no longer reads as running on a finished or signed anesthesia record; the Missing list names it.
- [staff] [phone] Starting a short case, the Where field stays above the keyboard while you type.
- [staff] [phone] Leaving a mission's Anesthesia settings with a change that is not saved asks first.
- [staff] [phone] On the anesthesia Page tab, a drug name is no longer broken inside the word at the largest text.
- [staff] [phone, web] The notice to a newly marked head of anesthesia no longer says that the settings are on the web only.
- [admins] [phone] In Edit Mission, the Anesthesia settings row no longer stands under the label "On the web admin".
- [staff] [phone, web] On the anesthesia page, two rates of one drip set close together are no longer printed over each other.
- [staff] [phone] The anesthesia page says "No dose charted yet." under Drugs only.
- [staff] [phone, web] The help of "Minutes between rounds in recovery" says the phone's After tab counts with it.
- [admins] [phone] On the demo, Beta Features shows the anesthesia record as on and locked, instead of "Not available in the demo".
- [staff] [phone] The Round button on the anesthesia watcher's screen shows its whole label.
- [staff] [phone] An open anesthesia case keeps its tabs in reach at the largest text sizes.
- [staff] [phone] An anesthesia case whose staffing was not chosen yet says so.
- [staff] [phone] The anesthesia forms can be filled in at the largest text sizes on a small phone.

### Upgrade notes

- Stored files need the key `FIRSTLINE_STORAGE_KEY` in the web app and the notifications server. Quick installs get it on the redeploy; note its fingerprint in Server Setup and keep a copy offline.
- New optional settings `PHONE_MIN_BUILD_IOS` and `PHONE_MIN_BUILD_ANDROID`: the oldest phone build allowed to sync. Empty (the default) means no minimum.
- Redeploy the sync service after the web app: every phone downloads its data again once.
- Everyone signs in again once in the browser after the update. Phones signed in before it keep going.

[Unreleased]: https://github.com/kessenma/firstline-emr/commits/main
