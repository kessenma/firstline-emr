# Demo: testing checklist

Kept next to [the plan](./demo-mode-plan.md). Each phase appends to it in its docs commit.

## Baseline before any change (15 Dec 2026, `main` at 72f3303)

| Check | Result |
| --- | --- |
| `pnpm check-types` in `apps/web` | 1 error, already there (`scripts/migrate-license-keys.ts`) |
| `pnpm test` in `apps/web` | 119 pass, 0 fail |
| `pnpm test` in `packages/shared` | 42 pass, 0 fail |

## Checked automatically

(each phase adds a table: what, how, result)

## For a person to check

(only what an agent can't: a real third-party account, wording, how it feels)

## Found along the way (not fixed)

(one line each, with the path)

## Phase 3 (phone, code only)

Branch `feat/demo-mode-mobile`, 15 Dec 2026. Built against [the contract](./demo-mode-contract.md)
with unit tests and fakes. No demo server existed, so nothing here was checked against one, and
nothing ran on a simulator or a phone.

| Check | Before (2c691b4) | After |
| --- | --- | --- |
| `pnpm check-types` in `apps/mobile` | 0 errors | 0 errors, also at each of the 10 commits |
| `pnpm test` in `apps/mobile` | 17 suites: 13 pass, 4 fail. 211 tests: 207 pass, 4 fail | 28 suites: 24 pass, 4 fail. 276 tests: 272 pass, 4 fail |
| The 4 failing suites | `App`, `AdminContext`, `SharedComponents`, `adminApi` (old mock problems) | The same 4, same failures |
| `eslint` on the 57 files touched | 2 errors (`LoginScreen.tsx`, already there) | The same 2 errors. 5 more `no-void` warnings, in the style the files already use |
| `pnpm test` in `packages/shared` | 47 pass | 47 pass |
| `commitlint --from 2c691b48 --to HEAD` | | Passes |

What the 65 new tests cover (11 new files, all next to the code):

| Area | File | Checks |
| --- | --- | --- |
| Profile to "is a demo" | `utils/__tests__/orgProfile.test.ts`, `services/__tests__/OrgProfileService.demo.test.ts` | A missing, null or malformed `demo` is not a demo (older servers); the flag belongs to the active server, survives the cache, follows the next fetch, and stays when the server can't be reached |
| Built-in address | `config/__tests__/demoServer.test.ts` | One constant; new installs point at it; forgetting the active server asks for an address again and keeps the other recent servers |
| Entering | `services/__tests__/AuthService.demo.test.ts` | Success stores exactly what a password sign-in stores; 404, 429, network error, the 20 s limit, a refused role, an answer that isn't a full sign-in |
| Leaving | `services/__tests__/DemoService.test.ts` | Forget the server, sign out, then the `LocalDataGuard` clearing step; still clears when sign-out fails |
| The 403 is not a sign-out | `services/__tests__/api.demo.test.ts`, `services/api/__tests__/BaseApiService.demo.test.ts`, `utils/admin/__tests__/adminApi.demo.test.ts`, `utils/__tests__/demoBlocked.test.ts` | Each client passes on the server's text and clears nothing; an ordinary 403 and a 401 behave as before |
| Push | `services/__tests__/PushNotificationService.demo.test.ts` | No permission prompt, no token request, no registration in the demo; unchanged elsewhere |
| Uploads | `services/__tests__/demoUploads.test.ts` | A request carrying a file is never sent in the demo and is answered with the demo's 403; text-only forms and every other server pass through |
| Admin note | `utils/__tests__/demoAdminSections.test.ts` | Every blocked id is a real dashboard section |

### Still needs a simulator or a phone

- [ ] Fresh install: **Try the demo**, **Continue**, and the patient dashboard shows the seeded
      patients. Count the taps (the plan says two) and time the entry.
- [ ] The banner on every tab, on an iPhone with a notch and on an iPhone SE, light and dark, large
      text: nothing hidden under it, no doubled gap at the top, bottom sheets and full-screen
      viewers still usable. The screens under the banner get their own safe-area provider; this
      is the part most likely to need adjusting.
- [ ] **Leave the demo**: back on "Your organization's address", the demo gone from Recent, the
      local database empty, and an organization's address still works afterwards.
- [ ] **Sign in with an account instead** with the reviewer account, then sign out: the demo's
      sign-in screen offers **Enter the demo** and doesn't enter by itself.
- [ ] The demo server switched off: **Try the demo** shows "The demo is unavailable right now. Try
      again later." and the address form is unchanged.
- [ ] A server that isn't a demo, and one without `demo` in its profile (an older build): no
      banner, sign-up, forgot password, push prompt and uploads as today.
- [ ] No push permission prompt after entering the demo; Settings has no device registration row.
- [ ] Taking a photo, recording a voice note and picking a document in the demo each say "Not
      available in the demo"; the server's storage holds no new file.
- [ ] Each blocked admin section shows the note; a blocked action in an open section (deny a
      user, delete a stored file) shows the server's message and the visitor stays signed in.
- [ ] An install signed in to the built-in server before this build, updated in place: it now
      talks to `demo.firstline.care`, shows the banner, and re-downloads its data once.
- [ ] Airplane mode in the demo still shows the synced patients (the plan's "Done when").
- [ ] Android: the banner clears the status bar.

### Found on the phone side (not fixed)

- `apps/mobile/src/services/powersync/PowerSyncService.ts` (`uploadData`): when every change in a
  batch is refused, the batch is retried without end; when some succeed, the refused ones are
  dropped. After a demo reset, an edit to a record that no longer exists could hold up later
  uploads until the visitor leaves the demo. The plan's reset table asks to confirm this; it
  isn't confirmed.
- `apps/mobile/src/services/GoLinkService.ts`: any 403 for a notice link reads "This notice was
  sent to a different account", a demo block included.
- `apps/mobile/src/utils/serverAddress.ts` (`isFirstlineCloud`): matches `https://firstline.care`
  only, so the passkey button never showed on `demo.firstline.care`. The demo check was added
  anyway.
- `apps/mobile/src/components/patient-chart/media-gallery/hooks/useMediaUpload.ts`: a chart photo
  taken offline is queued as `upload_patient_photo`; no code that sends that queue entry was
  found. Not checked on a device.
- `apps/mobile/src/components/admin/AdminDashboardView.tsx`: the section titled "Telegram Bot
  Settings" (`patientIntake`) is left open in the demo, because the plan lists patient intake
  settings as allowed. If the server blocks it, it shows the server's message.
- `apps/mobile/src/utils/admin/__tests__/adminApi.test.ts` and three other old suites fail for
  mock reasons unrelated to the demo.
- The admin sections' own forms are not unit-tested with a 403; only the clients under them are.
