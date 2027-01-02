# Phase 13: the lead's settings page on the phone

**Built 2027-01-01** on `feat/anes2-phone-settings`. Kyle, board question Q83: "Build the page
on the phone for the lead and for admins, as phase 13 says". That lifted the "after 6B" gate
below. As built: the Theatre list's row is drawn for the mission's lead and for admins; the
admin's row in Edit Mission opens the screen; the notice opens it for everyone but an admin,
who still lands on the admin section (notification taps, Q10). No Android pass.

Branch `feat/anes2-phone-settings` off `origin/main`, after 6B. Phone lane. Read D4, D20 and the
web page as it stands after honing.

**Starts:** after 6B: Kyle has seen the web page on the demo and his notes are in.
**Pushes alone:** no. **Phone build:** yes, JS only. **Migration, sync rule, access:** none.

Kyle, Q70: "we can build for web now, deploy to the demo/testing site, send me a link to view,
hone it, and then once looking good ship to mobile."

## What a person can do after it

- The notice "You are the anesthesia lead for {mission}" opens the settings screen on the phone.
- The lead changes the four settings there, with a connection.
- The team is listed with the leads' labels. Each person's level shows when the phone is online
  (phones do not hold kinds of care provider); offline the line is left out, not guessed.
- The lists an admin holds are shown read-only, with a line saying the editors are on the web.

## Files

- `apps/mobile/src/screens/anesthesia/MissionAnesthesiaSettingsScreen.tsx` (new) and its parts
  under `apps/mobile/src/components/anesthesia-settings/` (new, our folder).
- Reads: the settings from the synced `mission_anesthesia_settings` rows; the team from the
  synced membership and marker rows; levels from the web's team route when online.
- Writes: `PUT /api/anesthesia/mission-settings`, online only. Without a connection the controls
  are shown as they are and a line says a connection is needed.
- The ways in: the notice, and a row on the phone's Theatre list for leads and admins (a child
  the list already takes; named to the My cases lead).

## What it leaves on the web

The drug list and template editors, the History, and (in the drugs plan) Ask the clinic. Each
has a line on the phone saying where it is.

## Tests

Jest: the screen per caller (lead, admin, a member who is not lead, the Beta feature off); a
setting saved and read back; no connection; the level line present online and absent offline.

## Looked at on a simulator

A small and a large iPhone, light and dark, very large text; the notice tapped from the
lock screen list; airplane mode. Android on the emulator for the screen and Back.

## Review

Screenshots and a short recording to Kyle. The build goes to his phone with its group (Kyle,
Q73; the work order's D29).

## Docs that travel with it

`apps/docs/content/docs/admin/mission-anesthesia-settings.mdx` (the phone part),
`apps/docs/content/docs/clinicians/mobile-app/index.mdx`.

`CHANGELOG.md`, Added: `[staff] [phone] The anesthesia lead's settings for a mission, on the
phone (beta).`

## Done when

A lead changes a setting on the simulator, the web page shows it with the lead's name, and a
member who is not lead has no way in.
