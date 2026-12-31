# Demo: contract between server, web and phone

Companion to [the demo plan](./demo-mode-plan.md). Web and phone work are built in parallel
against this file. Change it first, then the code, and tell the other side.

Types live in `packages/shared/src/demo/` (exported from the package index) so the two clients
can't drift.

## 1. How a client knows it is on a demo

`GET /api/org/profile` (public, exists today) gains one optional field:

```ts
// packages/shared/src/demo/types.ts
export type DemoRole = "admin" | "doctor" | "triage" | "anesthesia" | "mental";

export interface DemoInfo {
  /** Roles a visitor may enter as with `role` alone. Since 20 Dec 2026: ["admin", "doctor"]. */
  roles: DemoRole[];
  /** One line for the banner and the entry. The server words it; clients show it as is. */
  notice: string;
  /** The choices the entry may offer (since 22 Dec 2026). Optional. */
  entry?: {
    kinds: Array<{ role: DemoRole; label: string; field?: string; specialties?: string[]; beta?: boolean; forSetup?: …; notFor?: DemoSetup[] }>;
    guides: Partial<Record<DemoRole, string>>;
  };
}

// PublicOrgProfile (packages/shared/src/org/types.ts)
demo?: DemoInfo | null;
```

- Absent or `null`: not a demo. Older servers never send it. Clients must treat a missing field
  as "not a demo" and behave exactly as today.
- Clients never decide by hostname or build type.
- `notice` today: `"Made-up patients. Yours alone, cleared after a day without use."` (until
  step B of [demo-per-visitor](./demo-per-visitor.md): "Demo. Made-up patients. Resets every
  night. Don't enter real data."). Clients show the server's wording as is; the phone falls back
  to `DEMO_NOTICE` from `@firstline/shared/demo` only when a server sends an empty one.
- `entryNote`: no longer sent (23 Dec 2026). From step A of [demo-per-visitor](./demo-per-visitor.md)
  servers sent a second line for the entry ("Your demo is yours alone and is cleared after a day
  without use."), which the notice now says itself. Phone builds that show it show nothing
  without it; current clients ignore it.
- `entry` ([specialties and demo entry](./specialties-and-demo-entry/README.md), D14): the kinds
  of account a visitor may ask for. `label` is the account type as people read it ("Triage",
  "Clinician"), `field` a clinician's field, and `specialties` the names one of which must be
  sent with that kind; a kind without the list takes no specialty. Today: `triage`, `doctor`
  with the field "Orthopedics" and its eight specialties, and (since 31 Dec 2026) `anesthesia`
  with the field "Anesthesia", `beta: true` and no list: its copy holds Anesthesia because the
  seeded anesthesia clinician it is made from does. A kind may carry `notFor`: the answers to
  "Surgical missions or telehealth?" after which it is not offered (`anesthesia`: `telehealth`,
  the anesthesia record needs surgery); clients leave it out after that answer
  (`kindOfferedAfter`, `entrySetup.ts`) and the server refuses it with that `setup` (400). A kind may carry `forSetup`: its field
  and names for an answer to "Surgical missions or telehealth?" (`doctor` after `telehealth`:
  "Medicine" and the built-in Medicine names). A request with that `setup` must send one of
  those names instead (`kindForSetup`, `entrySetup.ts`); older clients never send them. `guides` holds a docs address per kind
  and one under `admin` for what admin rights add. A client draws its questions from `entry`
  and nothing else; an older server sends none, and the client offers `roles` as before.
- `setup` / `setups` / `leftOutPatients` / `leftOutMissions` (org-modules D14, 31 Dec 2026): in the profile a
  visitor's own session reads, `setup` is their answer to "Surgical missions or telehealth?"
  (`types.ts` has the details). While it is `telehealth`, `leftOutPatients` lists the ids of the
  space's copies of the seeded (surgical) patients: the phone's synced lists leave them out
  (`patientIdsLeftOut`, `setupPatients.ts`), as the web's lists do on the server. Charts opened
  by id are not affected. Absent for everyone else. In the same profile `leftOutMissions` lists
  the seeded (surgical) missions, which the phone's mission lists leave out (`missionIdsLeftOut`,
  `setupMissions.ts`) as the web's mission routes do.

## 2. Entering

`POST /api/demo/session`

| | |
| --- | --- |
| Auth | None. Public route. |
| Body | One of three shapes, each with an optional `visitor`: `{ "role": "admin" }` (optional; defaults to the first in `demo.roles`); `{ "role", "adminRights", "specialty" }`; `{ "resume": true, "visitor" }` |
| 200 | The success body of `POST /api/auth/mobile-login` plus `visitor`: `{ success: true, authToken, powerSyncToken, user: {...}, visitor }`. No `requires2FA`, ever. |
| 400 | `{ error }` for anything that is not one of the three shapes: a role or a choice the server does not list, a field it does not know, a wrong type, a body over 1,024 bytes, `resume` without an id |
| 404 | Not a demo server. Same body as any unknown route. |
| 410 | `{ error: "That demo account is gone. Choose again." }`: `resume` with an id that finds no account |
| 429 | `{ error: "Too many tries. Wait a minute." }`, or 10 new visitors' accounts from one address in an hour |
| 503 | `{ error: "The demo is busy. Try again in a few minutes." }`: 300 visitors' accounts in use |

- The phone calls this after `switchToServer()` and feeds the result into the same code path a
  password sign-in uses.
- The web does not call it. The web signs in with NextAuth: `signIn("demo", { role })`, a
  credentials provider that exists only when the server is a demo.
- Entering may reset the data first (plan D4). A client just waits for the answer; allow 20 s.
- **A role alone** is one word from `demo.roles`, as every client sent before 22 Dec 2026, and
  means what it meant: `admin` is a triage account with admin rights, `doctor` a clinician
  (stored account type `Doctor`) without them.
- **The entry's choices** (`lib/demo/entryChoice.ts`): `role` is a word from `demo.entry.kinds`,
  `adminRights` is `true` or `false`, and `specialty` is one of that kind's names when the kind
  lists names and absent when it lists none. The choices are set on the visitor's own copy, new
  or found again, and nowhere else. `admin` takes no `adminRights`.
- **Resume**: `{ "resume": true, "visitor": "<id>" }` enters the account that id used last, as it
  is now. The other fields are not read, nothing is made, and no account answers 410.
- Every value is compared with the server's own lists. A user id, an e-mail, an account type or
  any other field answers 400 and nobody is signed in. Who a visitor entered as changes nothing
  in section 3: a blocked request is blocked for every kind of account, with and without admin
  rights.
- One visitor id, one space ([demo-per-visitor](./demo-per-visitor.md), step B): every account an
  id holds, of whatever kind (`admin`, `doctor`, `triage`), is in that visitor's one copy of the
  patients. The first account makes it and each further kind joins it. No choice, no resume and
  no later change of account type, specialty or admin rights moves an account to another space
  or leaves it without one; they change which charts of the space the account holds, by the
  chart rule: a triage account and any account with admin rights every chart of the space, a
  clinician without admin rights the charts their care teams, specialty and cases open.
- Seeded staff stay as seeded: a visitor changes their own account's type, specialties and
  admin rights and nobody else's. Seeded staff are in no space, and a visitor with admin rights
  still lists them and can name them by id. `PATCH /api/user/{id}` for a seeded account's type or
  specialties, and approving a seeded account's profile request (declining works), answer the
  403 of section 3 (`isSeededAccount` in `lib/demo/visitorTargets.ts`).
- `visitor` is the random id that finds the visitor's own copy of that seeded account
  ([demo-per-visitor](./demo-per-visitor.md)): 22-64 characters of `A-Z a-z 0-9 _ -`. Missing or
  unknown: a new copy is made and the answer's `visitor` is the id to keep (the phone keeps one per
  server; the web keeps it in the httpOnly `fl_demo_visitor` cookie, set on the sign-in page).

`POST /api/demo/leave`, body `{ "visitor": "<id>" }`, no auth: `200 { ok: true, left: n }`, `400`
for a missing or malformed id, `404` when not a demo. The copies of that id are no longer found,
their sessions end, and the nightly cleanup deletes them. The phone's **Leave the demo** calls it
(5 s at most; skipped offline) and forgets the id. "Start fresh" on the entry is this call followed
by a new entry: every account of the id is let go, and the new entry makes a new space, also when
the same id is sent again. The accounts let go and their space are deleted together by the next
reset, as are an account unused for a day and, once none of its accounts is in use, its space.

`POST /api/demo/visitor`, body `{ "visitor": "<id>" }` or, on the web, no id (the cookie is read),
no auth: is this visitor known? `200 { known: false }`, or
`200 { known: true, label, field, specialty, adminRights, lastUsed }` for the account that id used
last, as it is now. It names no account (no id, e-mail or name), says nothing about the visitor's
space or its patients, and changes nothing. `400` for any
other field or a malformed id, `429` after 20 calls a minute from one address, `404` when not a
demo. Only a visitor id finds an account: the server makes it (128 random bits,
`lib/demo/visitorCookie.ts`) and keeps only a hash of it.

`POST /api/demo/me`, body `{ "adminRights": true | false }` and nothing else, signed in (cookie or
Bearer token): gives or takes the admin rights of the signed-in visitor's own account.
`200 { ok: true, adminRights }`; `400` for any other body; `401` signed out; the 403 of section 3
when the signed-in account is a seeded one; `404` when not a demo. Rights are read on every
request, so the change holds from the next one. The `admins` row it writes carries the account's
space (a database trigger fills it), no chart row changes, and the account's phone gains or loses
the two admin buckets of the demo (`demo_space_admin`, `demo_admin`) and, for a clinician, the
rest of the space's charts.

## 3. Blocked actions

Any request the demo doesn't allow answers:

```
HTTP 403
{ "error": "Not available in the demo", "demo": true, "code": "demo_blocked" }
```

```ts
// packages/shared/src/demo/types.ts
export const DEMO_BLOCKED_CODE = "demo_blocked";
export interface DemoBlockedBody { error: string; demo: true; code: typeof DEMO_BLOCKED_CODE }
export function isDemoBlocked(status: number, body: unknown): body is DemoBlockedBody;
```

- Clients show `error` as they show any API error today. No special screen is required. Where a
  client knows in advance (an admin section, the password form), it shows the note instead of the
  control.
- A 403 with `demo: true` must never sign the user out or clear local data.
- Which requests are blocked is the server's business (`apps/web/lib/demo/policy.ts`). The phone
  does not carry a copy of the list.

## 4. Things that silently do nothing in a demo

The server accepts these and reports success, and nothing leaves it:

| Action | What the client sees |
| --- | --- |
| Message to a patient (Telegram) | Stored and shown as sent |
| Email, push, staff-bot message | The triggering action succeeds |
| Registering a push device | `200`, nothing stored (the phone should not ask for push permission in demo anyway) |

File uploads are **not** in this list: they answer the 403 above. Clients keep demo photos and
voice notes on the device and never send them (plan D10, Phase 3B). They show such an item with
the words "Demo: kept on this device, not uploaded". The chat's `send-photo` and `send-audio`
requests, which would point a message at an uploaded file, answer the same 403.

## 5. Reset

`POST /api/demo/reset`, `Authorization: Bearer <FIRSTLINE_SERVICE_KEY>`.
`200 { ok: true, reset: true | false, reason?: "locked" | "clean", visitorsKept? }`. `404` when not a demo.
`reason: "clean"`: nothing was changed since the last reset and the data is under 20 hours old,
so the call did nothing (every reset is replayed to syncing phones, so one with nothing to undo
is skipped). `reason: "locked"`: another reset is running.
Clients never call it. After a reset every seeded record has the same id as before, and sessions
stay valid. Visitors' own accounts used in the last 24 hours are kept (`visitorsKept`); the others,
and those left, go with the reset, which the nightly call now also runs for them. Visitors kept
also keep their own copy of the patients, edits included (docs/features/demo-per-visitor.md,
step B). A record created outside a kept visitor's copy is gone: a save to it answers `404` or `409`, and the client
shows "The demo was reset. Reload to continue." when `demo` is set.

## 6. Phone-only rules in demo

- **Try the demo** is a small secondary link on the first screen (`ServerChoiceScreen.tsx`), below
  the address field. Never the main button (App Review 2.2).
- The demo address is one constant, `DEMO_SERVER_URL`, in `apps/mobile/src/config/index.ts`:
  `https://demo.firstline.care`.
- The sign-in screen of a demo server (`LoginScreen.tsx`) has a demo panel. When the profile has
  `demo.entry`, the panel is the entry wizard (`components/demo/DemoWizard.tsx`, logic and
  words in `utils/demoWizard.ts`, a copy of the web's `demoEntry.ts` that a test keeps equal):
  the same questions as on the web, field and specialty in a sheet, only what `entry.kinds`
  lists, nothing selected for the visitor, and only the fields of section 2 in the request. It
  asks `POST /api/demo/visitor` first with the visitor id the phone keeps: a phone the server
  knows gets "Welcome back" with **Pick up where I left off** (`resume`) and **Start fresh**
  (`POST /api/demo/leave`, local demo data cleared, then the questions). **Continue** on the
  confirm card of **Try the demo** opens this panel and enters nothing.
- Without `demo.entry` (an older server) the panel keeps its buttons: **Enter the demo**, which
  sends no role, and, when `demo.roles` lists `doctor`, **Enter as a clinician**
  (`components/demo/DemoDoctorEntry.tsx`), which sends `{ "role": "doctor" }`, with one line
  saying what that account can try on the phone. **Continue** on the confirm card then enters
  with no role, as before.
- Profile shows the box **Your demo account** for a visitor's own account
  (`components/demo/DemoAccountBox.tsx`): its switch calls `POST /api/demo/me` and then the
  phone reads its rights from the server again (`refreshRights`). A seeded account never has
  the box.
- Banner on every signed-in screen with `demo.notice` and **Leave the demo** (signs out, clears
  local data through the existing `LocalDataGuard` path, returns to the first screen).
- The banner has a close button ("Close the demo banner"). Closed, it stays closed for that
  visitor on that phone, also after a relaunch (MMKV `demo_banner_closed:<server>` holds the
  visitor's mark, `demoVisitorMark` in `@firstline/shared/demo`: the part of the visitor's
  made-up address their accounts share). A new visitor sees it again, and **Leave the demo**
  forgets it. While it is closed, Profile offers **Leave the demo** under **Logout**
  (`components/demo/DemoLeaveButton.tsx`). Builds from before 23 Dec 2026 have no close button.
- While the banner is closed, a small **Demo** pill sits in the header of Home, Patient
  Dashboard, the chart, Messages, Notifications and Profile (`components/demo/DemoHeaderMark.tsx`,
  accessible name "Demo account", wording `DEMO_MARK_TEXT` in `@firstline/shared/demo`). Tapping it
  shows the banner again. Never shown on a server that is not a demo.
- Hidden in demo: sign-up, forgot password, 2FA setup, passkey buttons, push permission prompt,
  device registration.

## 7. Web-only rules in demo

- `/auth/login` shows the demo's entry in a card above the form. The password form stays visible
  for the private reviewer account (plan Q5). When the profile has `demo.entry`, the card is the
  entry wizard (`components/demo/EntryWizard.tsx`): it asks for admin rights, for triage or
  clinician with a specialty, and whether to show "Start here" first, offers only what
  `entry.kinds` lists, selects nothing for the visitor, and sends only the fields of section 2
  (the third answer is not sent: it stays in the browser). It asks `POST /api/demo/visitor` first: a
  browser the server knows gets "Welcome back" with **Pick up where I left off** (`resume`) and
  **Start fresh** (`POST /api/demo/leave`, then the questions). Without `demo.entry` (an older
  server) the card keeps its buttons: **Enter the demo**, and **Enter as a doctor** when
  `demo.roles` lists `doctor`.
- Profile shows the box **Your demo account** for a visitor's own account
  (`components/demo/DemoAccountBox.tsx`): its switch calls `POST /api/demo/me` and then has the
  session read again. A seeded account never has the box.
- The "Start here" card (`components/start-here/StartHereCard.tsx`) is drawn on the Patient
  Dashboard only on a demo, only for a visitor's own account, and only when the visitor asked
  for it at the entry. Whether it is wanted, and that it was closed, is one word in the
  browser's `localStorage` (`fl_demo_start_here`); no route is called for it. Its two chart
  steps open a made-up patient picked from the list the account already reads
  (`GET /api/patient`). **Start here** in Profile is not a demo rule: every triage and
  clinician account has it on every server.
- The demo provider takes the fields of section 2 as form text: `role`, `adminRights` (`"true"`
  or `"false"`), `specialty`, `resume` (`"true"`). The visitor id is never a field: it is read
  from the `fl_demo_visitor` cookie, also by `/api/demo/visitor` and `/api/demo/leave`.
- Banner in `app/ClientLayout.tsx` with `demo.notice`. Its close button ("Close the demo banner")
  keeps it closed for that visitor in that browser: `localStorage` `fl_demo_banner_closed` holds
  the visitor's mark (as on the phone), and the page's boot script marks `<html>` so a closed
  banner doesn't flash while the session is read (`components/demo/bannerClose.ts`). A new
  visitor sees it again; **Leave the demo** forgets it. A refusal of the demo still shows in
  the banner for six seconds when it is closed. The menu's **Leave the demo** stays. While it is
  closed, a small **Demo** pill beside the organization's name in the top bar says it is a demo
  (`components/demo/DemoHeaderMark.tsx`, same wording as the phone); clicking it shows the banner
  again.
- Every response carries `X-Robots-Tag: noindex, nofollow`.

## 8. Server switches

| Name | Meaning |
| --- | --- |
| `DEMO_MODE` | `true` turns the demo on, but only together with the `demo_state` row (plan D2). Anything else, or unset: off. |
| `FIRSTLINE_SERVICE_KEY` | Existing. Authorizes `/api/demo/reset`. |
| `DEMO_REVIEWER_PASSWORD` | Optional, demo only. When set, every reset also creates the admin account `reviewer@demo.firstline.local` with this password (plan Q5). Clients need to know nothing about it: it signs in through the ordinary password form. |

`isDemo()` in `apps/web/lib/demo/config.ts` is the only place that reads them.

## 9. Add demo patients

A demo visitor's own account (the session's; `demo.setup` is in the profile for them alone) can
add made-up patients to its own space from the demo's pool (Kyle's DP1-DP5). Types, words and
answer readers: `@firstline/shared/demo` (`addPatients.ts`); server: `lib/demo/addPatients.ts`.

| Request | Answer |
| --- | --- |
| `GET /api/demo/patients/add` | 200 `{ kind, language, remaining, total }`: `kind` is `telehealth` for a telehealth visitor, `surgical` otherwise; `language` the visitor's last choice (default `ar` for telehealth, `en` for surgical) |
| `POST /api/demo/patients/add` `{ language?, count? }` | 200 `{ ok: true, patientIds, medgemmaAsked, message, kind, language, remaining, total }` |
| | 400 `{ error }`: `language` not a pool language (`ar`, `en`) or `mix`; `count` not 1-5 |
| | 401 nobody signed in; 403 the demo's refusal body for anyone who is not a visitor's own account; 404 off a demo |
| | 409 `{ error, kind, remaining: 0, total }`: every case of the pool was drawn by this visitor |
| `POST /api/demo/sample-intake` (old builds) | 200 `{ ok, patientIds, medgemmaAsked, message }`: the same with Arabic and 5 |

- 5 cases a tap (`ADD_DEMO_PATIENTS_COUNT`), at random, never one this visitor's space already
  drew; with fewer left, what is left. Mix gives the pool's languages in turn (3 and 2).
- The patients reach the phone by sync like any other in the space. Clients refresh the list and
  MedGemma's marks at once and every 15 s for four minutes after an add.
- Nothing in an answer names a case's test labels (expected specialty, look first, reason): they
  stay in the server's `demo_patient_pool` table, which is not synced or backed up.
- Clients show one line under the button (`demoPatientsLine`): what the button does and how many
  are left, "Adding 5 patients…", the server's `message` plus what is left, or "You have added
  all 100 demo patients. Leave the demo to start again." with the button off.

