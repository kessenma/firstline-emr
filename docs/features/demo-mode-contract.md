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
  /** Roles a visitor may enter as. Phases 1-3: ["admin"]. */
  roles: DemoRole[];
  /** One line for the banner. The server words it; clients show it as is. */
  notice: string;
}

// PublicOrgProfile (packages/shared/src/org/types.ts)
demo?: DemoInfo | null;
```

- Absent or `null`: not a demo. Older servers never send it. Clients must treat a missing field
  as "not a demo" and behave exactly as today.
- Clients never decide by hostname or build type.
- `notice` today: `"Demo. Made-up patients. Resets every night. Don't enter real data."`

## 2. Entering

`POST /api/demo/session`

| | |
| --- | --- |
| Auth | None. Public route. |
| Body | `{ "role": "admin" }` (`role` optional, defaults to the first in `demo.roles`) |
| 200 | Exactly the success body of `POST /api/auth/mobile-login`: `{ success: true, authToken, powerSyncToken, user: {...} }`. No `requires2FA`, ever. |
| 400 | `{ error }` for a role not in `demo.roles` |
| 404 | Not a demo server. Same body as any unknown route. |
| 429 | `{ error: "Too many tries. Wait a minute." }` |

- The phone calls this after `switchToServer()` and feeds the result into the same code path a
  password sign-in uses.
- The web does not call it. The web signs in with NextAuth: `signIn("demo", { role })`, a
  credentials provider that exists only when the server is a demo.
- Entering may reset the data first (plan D4). A client just waits for the answer; allow 20 s.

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
`200 { ok: true, reset: true | false, reason?: "locked" | "clean" }`. `404` when not a demo.
`reason: "clean"`: nothing was changed since the last reset and the data is under 20 hours old,
so the call did nothing (every reset is replayed to syncing phones, so one with nothing to undo
is skipped). `reason: "locked"`: another reset is running.
Clients never call it. After a reset every seeded record has the same id as before, and sessions
stay valid. A record a visitor created is gone: a save to it answers `404` or `409`, and the client
shows "The demo was reset. Reload to continue." when `demo` is set.

## 6. Phone-only rules in demo

- **Try the demo** is a small secondary link on the first screen (`ServerChoiceScreen.tsx`), below
  the address field. Never the main button (App Review 2.2).
- The demo address is one constant, `DEMO_SERVER_URL`, in `apps/mobile/src/config/index.ts`:
  `https://demo.firstline.care`.
- Banner on every signed-in screen with `demo.notice` and **Leave the demo** (signs out, clears
  local data through the existing `LocalDataGuard` path, returns to the first screen).
- Hidden in demo: sign-up, forgot password, 2FA setup, passkey buttons, push permission prompt,
  device registration.

## 7. Web-only rules in demo

- `/auth/login` shows an **Enter the demo** card above the form. The password form stays visible
  for the private reviewer account (plan Q5).
- Banner in `app/ClientLayout.tsx` with `demo.notice`.
- Every response carries `X-Robots-Tag: noindex, nofollow`.

## 8. Server switches

| Name | Meaning |
| --- | --- |
| `DEMO_MODE` | `true` turns the demo on, but only together with the `demo_state` row (plan D2). Anything else, or unset: off. |
| `FIRSTLINE_SERVICE_KEY` | Existing. Authorizes `/api/demo/reset`. |
| `DEMO_REVIEWER_PASSWORD` | Optional, demo only. When set, every reset also creates the admin account `reviewer@demo.firstline.local` with this password (plan Q5). Clients need to know nothing about it: it signs in through the ordinary password form. |

`isDemo()` in `apps/web/lib/demo/config.ts` is the only place that reads them.

## 9. The patient's side

Plan: [demo-telegram-plan.md](./demo-telegram-plan.md). Built so far: the patient form (its
Phase 2B, web). The Telegram part is planned there and adds to this section when it is built.

`POST /api/demo/intake`

| | |
| --- | --- |
| Auth | A signed-in session, like any staff route. Every demo visitor has one. |
| Body | None. |
| 200 | `{ success: true, formPath, formUrl, patientId }` (`DemoIntakeStart` in `@firstline/shared/demo`) |
| 401 | `{ error }` without a session |
| 404 | Not a demo server. Same body as any unknown route. |
| 429 | `{ error: "Too many tries. Wait a few minutes." }` after 5 from one address in 10 minutes |

- The server makes a patient who has not filled in the form, a chat row and a form link, with
  the product's own helpers. The chat id is made-up text (`demo-form-` and random hex), not a
  number, so no Telegram account can have it. Nothing is sent to anyone.
- `formPath` is the product's form page (`/telegram-patient/<token>`), which needs no session.
  The web opens it in a new tab. `formUrl` is the same address in full, for a client that opens
  a browser. The link works for a day.
- The patient is an ordinary demo patient: every visitor sees it at once, without a name until
  the form is sent, and the next reset removes it. At most 20 unfinished ones exist; the oldest
  goes when a new one starts.
- On a demo the form page shows a note, **Fill with sample data**, and a line after sending.
  A form is sent once: a second send answers `409`.
- The route marks the write itself (section 5), because the proxy leaves `/api/demo/` out.
