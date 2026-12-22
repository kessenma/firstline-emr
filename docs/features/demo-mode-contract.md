# Demo: contract between server, web and phone

Companion to [the demo plan](./demo-mode-plan.md). Web and phone work are built in parallel
against this file. Change it first, then the code, and tell the other side.

Types live in `packages/shared/src/demo/` (exported from the package index) so the two clients
can't drift.

## 1. How a client knows it is on a demo

`GET /api/org/profile` (public, exists today) gains one optional field:

```ts
// packages/shared/src/demo/types.ts
export type DemoRole = "admin" | "doctor" | "triage";

export interface DemoInfo {
  /** Roles a visitor may enter as. Phases 1-3: ["admin"]. Since 20 Dec 2026: ["admin", "doctor"]. */
  roles: DemoRole[];
  /** One line for the banner. The server words it; clients show it as is. */
  notice: string;
  /** One line on the demo entry: what is the visitor's and when it is cleared. Optional. */
  entryNote?: string;
}

// PublicOrgProfile (packages/shared/src/org/types.ts)
demo?: DemoInfo | null;
```

- Absent or `null`: not a demo. Older servers never send it. Clients must treat a missing field
  as "not a demo" and behave exactly as today.
- Clients never decide by hostname or build type.
- `notice` today: `"Demo. Made-up patients. Resets every night. Don't enter real data."`
- `entryNote` (since step A of [demo-per-visitor](./demo-per-visitor.md)): shown under the notice
  on the web entry card, the phone's demo sign-in panel and the "Try the demo" confirm card. An
  older server sends none; the clients then show nothing.

## 2. Entering

`POST /api/demo/session`

| | |
| --- | --- |
| Auth | None. Public route. |
| Body | `{ "role": "admin", "visitor": "<id>" }` (both optional; `role` defaults to the first in `demo.roles`) |
| 200 | The success body of `POST /api/auth/mobile-login` plus `visitor`: `{ success: true, authToken, powerSyncToken, user: {...}, visitor }`. No `requires2FA`, ever. |
| 400 | `{ error }` for a role not in `demo.roles` |
| 404 | Not a demo server. Same body as any unknown route. |
| 429 | `{ error: "Too many tries. Wait a minute." }`, or 10 new visitors' accounts from one address in an hour |
| 503 | `{ error: "The demo is busy. Try again in a few minutes." }`: 300 visitors' accounts in use |

- The phone calls this after `switchToServer()` and feeds the result into the same code path a
  password sign-in uses.
- The web does not call it. The web signs in with NextAuth: `signIn("demo", { role })`, a
  credentials provider that exists only when the server is a demo.
- Entering may reset the data first (plan D4). A client just waits for the answer; allow 20 s.
- `role` is one word from `demo.roles`. The server maps each role to one seeded account
  (`lib/demo/session.ts`): `admin` is a triage account with admin rights, `doctor` an approved
  Doctor account without them. A user id, an e-mail or an account type in its place answers 400.
  Who a visitor entered as changes nothing in section 3: a blocked request is blocked for every
  visitor.
- `visitor` is the random id that finds the visitor's own copy of that seeded account
  ([demo-per-visitor](./demo-per-visitor.md)): 22-64 characters of `A-Z a-z 0-9 _ -`. Missing or
  unknown: a new copy is made and the answer's `visitor` is the id to keep (the phone keeps one per
  server; the web keeps it in the httpOnly `fl_demo_visitor` cookie, set on the sign-in page).

`POST /api/demo/leave`, body `{ "visitor": "<id>" }`, no auth: `200 { ok: true, left: n }`, `400`
for a missing or malformed id, `404` when not a demo. The copies of that id are no longer found,
their sessions end, and the nightly cleanup deletes them. The phone's **Leave the demo** calls it
(5 s at most; skipped offline) and forgets the id.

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
- The sign-in screen of a demo server (`LoginScreen.tsx`) shows **Enter the demo**, which sends
  no role. When `demo.roles` lists `doctor` it shows a second button, **Enter as a doctor**
  (`components/demo/DemoDoctorEntry.tsx`), which sends `{ "role": "doctor" }`, with one line
  saying what a doctor can try on the phone. **Try the demo** and its confirm card still enter
  with no role.
- Banner on every signed-in screen with `demo.notice` and **Leave the demo** (signs out, clears
  local data through the existing `LocalDataGuard` path, returns to the first screen).
- Hidden in demo: sign-up, forgot password, 2FA setup, passkey buttons, push permission prompt,
  device registration.

## 7. Web-only rules in demo

- `/auth/login` shows an **Enter the demo** card above the form. The password form stays visible
  for the private reviewer account (plan Q5). When `demo.roles` lists `doctor`, the card has a
  second button, **Enter as a doctor**, with one line saying what a doctor can try.
- Banner in `app/ClientLayout.tsx` with `demo.notice`.
- Every response carries `X-Robots-Tag: noindex, nofollow`.

## 8. Server switches

| Name | Meaning |
| --- | --- |
| `DEMO_MODE` | `true` turns the demo on, but only together with the `demo_state` row (plan D2). Anything else, or unset: off. |
| `FIRSTLINE_SERVICE_KEY` | Existing. Authorizes `/api/demo/reset`. |
| `DEMO_REVIEWER_PASSWORD` | Optional, demo only. When set, every reset also creates the admin account `reviewer@demo.firstline.local` with this password (plan Q5). Clients need to know nothing about it: it signs in through the ordinary password form. |

`isDemo()` in `apps/web/lib/demo/config.ts` is the only place that reads them.
