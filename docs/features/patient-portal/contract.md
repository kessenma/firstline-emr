# Patient portal: contract

What packages must agree on. The lead writes the shared code for it in Phase 1 and changes it
only through a "Needs from lead" request. Names here are the names in code.

## Corrections after wave 1 (these win over the sections below)

- **Seam sender**: `sender` is the name and id the route resolved (photo/audio fall back to
  "System"/"Unknown Sender"; a pharmacist's cancellation signs as the clinic), not always
  `resolveSenderIdentity(session)`. Caption rules live in `apps/web/lib/patient-channel/deliver.ts`
  (photo `\n\n-- Name`; audio ` - Sent by Name`, or `Audio message - Sent by Name`); the portal path
  reuses them. New error class `TelegramMediaRefusedError` (extends `TelegramSendError`, carries
  `status`, `statusText`, `details`). `deliver.ts` re-exports the error classes and `SignatureMode`.
- **Tables**: `portal_mission_settings`, `portal_patient_state` and `portal_notice_texts` have an
  `id` primary key (restores match on `id`); the natural keys (`mission_id`, `patient_id`,
  `(scope_key, language)`) are unique indexes. `chart_changes.changes` is `jsonb`. The trigger
  refuses an UPDATE that changes anything recorded (same-value rewrites and `actor_user_id` set
  null pass). Deleting a mission must also delete its `portal_notice_texts` rows (Phase 4).
- **Channel of seeded patients**: patients without a Telegram chat answer `none`, as today.
- **Bot ↔ web JSON**: Go sends `chatId` and `fromId` as decimal strings and `messageId` as a number;
  `editText` and `reply` are optional in answers. `pp:open` goes to `/link`, never to `/callback`.
  `normalizePairingCode` accepts Western, Arabic-Indic (٠-٩) and Persian (۰-۹) digits and any
  whitespace including no-break space; deep links send only the 6 digits.
- **Buttons**: Telegram accepts `http(s)` and `tg://` button URLs but refuses localhost; the bot
  falls back to the link in the text.
- **Bot fixed texts**: link codes are accepted only in private chats (fix on `main`, cfb94c99).

Shared code: `packages/shared/src/patient-portal/` (export `@firstline/shared/patient-portal`).

| File (Phase 1 creates) | Holds |
|---|---|
| `packages/shared/src/patient-portal/index.ts` | Re-exports |
| `packages/shared/src/patient-portal/types.ts` | Every request and response type below, the enums |
| `packages/shared/src/patient-portal/routes.ts` | `PORTAL_ROUTES`, `PORTAL_BOT_ROUTES`, `PORTAL_STAFF_ROUTES` (path builders) |
| `packages/shared/src/patient-portal/rules.ts` | `decideChannel`, `PORTAL_TIMINGS`, `SESSION_BOUNDS`, `normalizePairingCode`, `checkNoticeText`, `fillNoticeText` |
| `packages/shared/src/patient-portal/texts/` | Patient texts per area, all 8 languages (skeleton in Phase 1, filled by the phase that shows them) |
| `packages/shared/src/patient-portal/rules.test.ts` | Pure tests (`bun test`) |
| `packages/shared/src/patient-portal/docsLinks.ts` | `PORTAL_DOCS_LINKS`: every docs address the app shows (`docs.md` → In-app help links) |

## Enums

```ts
export type PortalMode = "telegram" | "portal" | "chooser";
export type PatientChannel = "telegram" | "portal" | "none";
export type ChannelChoice = "telegram" | "portal";            // Patient chooses
export type SessionEndReason =
  | "signed_out" | "signed_out_everywhere" | "idle" | "max_age"
  | "mode_changed" | "relinked" | "admin_ended";
export type NoticeKind = "doorbell" | "invite" | "mode_changed";
export type NoticeStatus = "pending" | "sending" | "sent" | "skipped" | "failed";
export type MessageVia = "portal" | "telegram" | "staff_portal" | "staff_telegram";
export type ChartChangeActor = "staff" | "patient" | "system";
export type ChartChangeVia = "web" | "phone" | "portal" | "import";
export type ChartChangeAction = "create" | "update" | "remove";
export type NoticeTextChoice = "plain" | "clinic" | "care_team" | "custom";
```

Constants (`rules.ts`):

```ts
export const PORTAL_TIMINGS = {
  linkTtlMin: 10, maxLiveLinks: 3,
  pairingTtlMin: 5, maxBadCodes: 5, badCodeWindowMin: 15,
  pairingStartsPerIp: 10, pairingStartWindowMin: 10,
  doorbellGatherMin: 2, presenceWindowMin: 2, doorbellRecheckMin: 1,
  doorbellRemindAfterHours: 6, doorbellMaxPerDay: 4,
  portalReplyEveryMin: 10,              // "this clinic uses the portal" reply, per chat
  pollEverySec: 10, pairingPollSec: 2,
  tickEveryMs: 15_000, tickMaxNotices: 20,
} as const;
export const SESSION_BOUNDS = {
  idleMin: { min: 5, max: 240, default: 30 },
  maxHours: { min: 1, max: 72, default: 12 },
} as const;
```

## The channel decision

```ts
export function decideChannel(f: {
  hasTelegramChat: boolean;
  missionMode: PortalMode | null;       // null: patient has no mission
  orgDefaultMode: PortalMode;           // portal_settings.default_mode
  choice: ChannelChoice | null;         // portal_patient_state.channel_choice
}): PatientChannel;
```

Rules: README → Flows → "Which channel". Pure; the web reads the facts in
`apps/web/lib/patient-channel/decide.ts` (`channelForPatient(patientId)`, one query; Phase 1) and
nowhere else decides.

## The `deliverToPatient()` seam (Phase 0 creates, Phase 4 adds the portal path)

File: `apps/web/lib/patient-channel/deliver.ts`. The only place a staff send chooses Telegram or
the portal. Phase 0 keeps every request and stored row exactly as today.

```ts
export type PatientDelivery =
  | { kind: "text"; text: string; signatureMode?: SignatureMode; omitSignature?: boolean;
      originalMessage?: string; followUps?: string[] }
  // mediaUrl: the signed URL the route gets today; the stored copy drops the query string, as
  // send-photo does now. Phase 0 copies each route's own caption and signature rules in unchanged.
  | { kind: "photo"; mediaUrl: string; caption?: string }
  | { kind: "audio"; mediaUrl: string; caption?: string };

export interface DeliverInput {
  chatId: string;                      // the thread's chat id (routes already have it)
  patientId: string | null;            // null: thread without a patient (old chats)
  sender: { name: string; id: string | null };   // resolveSenderIdentity(session)
  delivery: PatientDelivery;
}

export interface DeliverResult {
  channel: "telegram" | "portal";
  savedMessage: TelegramMessage;       // what addMessageToThread stored (first message)
  telegramResponse?: unknown;          // telegram only, as the routes return it today
}

export async function deliverToPatient(input: DeliverInput): Promise<DeliverResult>;
```

- Telegram path: exactly today's calls (`sendTelegramText`, `callTelegramBotApi("sendPhoto" |
  "sendAudio", …)`, including send-photo's `ignoreApiUrlSetting`), then `addMessageToThread`.
  Errors keep their classes (`TelegramNotConfiguredError`, `TelegramSendError`) so the routes'
  answers don't change.
- Portal path (Phase 4 on): `addMessageToThread` only (same message shape, same signature rules
  applied to the stored text), `portal_message_meta` row `staff_portal`, then
  `queueDoorbell(patientId)` from `apps/web/lib/portal/notices/queue.ts` (Phase 6; a no-op stub
  until then). No Bot API call of any kind.
- Phase 0 may adjust these shapes to what each route really does (report under "Mismatches"); the
  lead then updates this section.
- Callers (Phase 0 moves them): `apps/web/app/api/telegram-thread/[telegramChatId]/send-text/route.ts`,
  `apps/web/app/api/telegram-thread/[telegramChatId]/send-photo/route.ts`,
  `apps/web/app/api/telegram-thread/[telegramChatId]/send-audio/route.ts`,
  `apps/web/app/api/patient/[id]/medications/rx-order/[rxOrderId]/send-to-patient/route.ts`,
  `apps/web/lib/rx-cancellation.ts`.

## Patient portal API (`/api/portal/*`)

Caller: the patient's browser with the portal cookie. Never reads the staff session; never imports
`@/lib/telegram-send` or anything under `apps/web/lib/portal/bot/`. Every route: a patient whose channel
isn't portal (or chooser, for signing in to choose) → 404 `{code: "not_found"}` (D19); no or ended session → 401 `{code: "signed_out", reason?: SessionEndReason}`;
a write whose `Origin` isn't the server's own address → 403.

| Method, path | Request | Answer | Phase |
|---|---|---|---|
| POST `/api/portal/sign-in/link` | `{token}` | 200 `{ok: true}` + cookie · 410 `{code: "link_not_usable"}` | 2 |
| POST `/api/portal/sign-in/pairing` | `{}` | `{pairingId, code, expiresAt, botLink}` + secret cookie `fl_portal_pair` · 429 | 2 |
| GET `/api/portal/sign-in/pairing/{id}` | secret cookie | `{status: "waiting" \| "denied" \| "expired" \| "gone"}` · `{status: "signed_in"}` + cookie | 2 |
| GET `/api/portal/session` | — | `PortalSessionInfo` | 2 |
| POST `/api/portal/sign-out` | `{everywhere?: boolean}` | 204 | 2 |
| GET `/api/portal/messages` | `?before=<iso>&limit=50` or `?after=<iso>` | `{messages: PortalMessage[], readThrough: string \| null}` | 5 |
| POST `/api/portal/messages` | `{text, clientId}` (`clientId` makes a resend idempotent) | `{message: PortalMessage}` | 5 |
| POST `/api/portal/messages/upload-photo` | multipart `file`, `clientId` | `{message}` | 5 |
| POST `/api/portal/messages/upload-audio` | multipart `file`, `durationSec`, `clientId` | `{message}` | 5 |
| POST `/api/portal/read` | `{through: string}` | 204 | 5 |
| POST `/api/portal/presence` | `{visible: boolean}` | 204 | 5 |
| GET `/api/portal/media` | `?key=` | the file (streamed) · 404 | 5 |
| GET `/api/portal/me` | — | `PortalMe` | 5 |
| POST `/api/portal/language` | `{language: PatientLanguage, scope: "session" \| "profile"}` | `PortalSessionInfo` | 5 |
| POST `/api/portal/channel` | `{channel: ChannelChoice}` (chooser missions only) | `{channel}` | 5 |
| GET `/api/portal/documents` | — | `{prescriptions: PortalPrescription[], visits: PortalVisit[], intake: PortalIntake}` | 7 |
| GET `/api/portal/prescriptions/{id}` | — | `PortalPrescriptionDetail` | 7 |
| POST `/api/portal/intake` | — | `{url}` (the existing intake form for this patient) | 7 |
| GET `/api/portal/health` | — | `{allergies, medications, problems: PortalListItem[]}` | 7 |
| PATCH `/api/portal/me` | `Partial<{phone, email, city, country, occupation}>` | `PortalMe` | 9 |
| POST `/api/portal/health/items` | `{kind: "allergy" \| "medication", text, reaction?, doseText?}` | `{item}` | 9 |
| PATCH `/api/portal/health/items/{id}` | `{text?, reaction?, doseText?, status?: "inactive"}` | `{item}` · 202 `{request: "sent_to_care_team"}` for an allergy removal | 9 |

Types (`types.ts`):

```ts
export interface PortalSessionInfo {
  patient: { firstName: string | null; language: PatientLanguage; storedLanguage: string | null };
  sessionLanguage: PatientLanguage | null;      // "just for now"
  rtl: boolean;
  clinic: { name: string; logoUrl: string | null };
  mission: { name: string } | null;
  channel: PatientChannel; mode: PortalMode;
  session: { idleMinutes: number; expiresAt: string };
}
export interface PortalMessage {
  id: string; at: string; from: "me" | "care_team";
  senderName: string | null;                    // staff display name as stored, null for "me"
  type: "text" | "image" | "audio" | "video" | "file";
  text: string; translatedText: string | null;
  mediaKey: string | null;                      // fetch through /api/portal/media
  via: MessageVia | null;
  card?: { kind: "call"; url: string } | { kind: "prescription"; id: string };
}
export interface PortalMe {
  details: { firstName: string | null; lastName: string | null; dob: string | null;
             phone: string | null; email: string | null; city: string | null;
             country: string | null; occupation: string | null; language: string | null };
  devices: { id: string; label: string; lastSeenAt: string; current: boolean }[];
  doorbell: "ok" | "blocked";
  careTeam: { name: string; role: string | null }[];
}
export interface PortalListItem { id: string; kind: "allergy" | "medication" | "problem";
  text: string; reaction: string | null; doseText: string | null; status: string;
  fromPatient: boolean; updatedAt: string }
```

`PortalPrescription`, `PortalPrescriptionDetail`, `PortalVisit`, `PortalIntake`: Phase 7 adds them
to `types.ts` (fields: README → D14, F30; a visit carries date, kind, reason, clinician name,
readings, never `note`).

## Bot ↔ web (`/api/portal-bot/*`)

Caller: the Go notifications server with `Authorization: Bearer $FIRSTLINE_SERVICE_KEY`
(`validateApiKey`). Never reads a session. These routes may send through `callTelegramBotApi`
(tick only). Texts in answers are final (language chosen by the web); Go sends them as they are.

| Method, path | Request | Answer | Phase |
|---|---|---|---|
| POST `/api/portal-bot/link` | `{chatId}` | `{reply: BotReply}` | 2 |
| POST `/api/portal-bot/pairing/claim` | `{chatId, code}` (raw text; the web normalizes) | `{matched: boolean, reply?: BotReply}` | 2 |
| POST `/api/portal-bot/callback` | `{chatId, fromId, data, messageId}` | `{answer: string, editText?: string, reply?: BotReply}` | 2 (pairing), 5 (choice), 6 (open) |
| POST `/api/portal-bot/tick` | `{}` | `{state: "off" \| "on", sent: number, waiting: number, nextInMs: number \| null}` | 6 |
| PATCH `/api/telegram-thread/{chatId}/save-message` (existing) | unchanged | adds optional `reply?: BotReply` for portal-mode patients | 6 |

```ts
export interface BotReply {
  text: string;                               // plain text, no parse mode
  urlButton?: { label: string; url: string };   // sign-in link (https only; Telegram refuses others)
  callbackButtons?: { text: string; data: string }[][];
}
```

Callback data (≤ 64 bytes, verify against the API docs): `pp:open`, `pp:y:<pairingId>`,
`pp:n:<pairingId>`, `pp:ch:portal`, `pp:ch:telegram`. Deep link start payload for pairing:
`pp_<6 digits>` (start parameters allow letters, digits, `_` and `-`, up to 64 characters; verify
against the API docs).

Go side (Phase 3): the patient bot's handler relays `update.CallbackQuery` (private chats only, as
`StaffBot.handleCallback` does), calls `/api/portal-bot/link` for `/portal`, `/start portal` and
`pp:open`, calls `/api/portal-bot/pairing/claim` before `extractLinkCode`, sends `reply` after a
successful save-message, and runs a second knocker like `AutoSender` against
`/api/portal-bot/tick`. On a non-2xx answer from the web, Go sends nothing patient-facing except
its one fixed fallback ("Something went wrong. Please try again in a few minutes.").

## Staff side

| Method, path | Caller | Answer | Phase |
|---|---|---|---|
| GET `/api/patient/{id}/channel` | staff session or Bearer, chart rule (`denyUnlessChartAccess`) | `{channel: PatientChannel, mode: PortalMode, doorbell: "ok" \| "blocked" \| null, portalLastSeenAt: string \| null}` | 4 |
| GET `/api/patient/{id}/chart-changes` | same | `{changes: ChartChangeRow[]}` (`?target=<itemId>` filters) | 8 |
| GET, PUT `/api/admin/portal/settings` | admin | `PortalOrgSettings` | 4 |
| GET, PUT `/api/admin/portal/missions/{missionId}` | admin | `PortalMissionSettings` | 4 |
| GET, PUT `/api/admin/portal/notice-texts` | admin, `?scope=org\|<missionId>` | `{choice, basedOn, texts: Partial<Record<PatientLanguage, string>>}` | 6 |
| POST `/api/admin/portal/notice-texts/preview` | admin | `{text}` (filled with the clinic name, in the asked language) | 6 |
| POST `/api/admin/portal/missions/{missionId}/invite` | admin | `{queued: number}` | 6 |

Each `/api/admin/portal/*` route gets a rule in `apps/web/lib/demo/policy.ts` in the same change
(lead): reads allowed, writes blocked on a demo except settings, which a demo visitor may change
(reset undoes them).

`/api/org/profile` gains nothing: whether a patient may use the portal is `channelForPatient`.

## Tables (Phase 1 migration)

Schema files Phase 1 creates: `apps/web/db/schema/patientPortal.ts` (all `portal_*`) and
`apps/web/db/schema/chartChanges.ts`. Timestamps are `timestamptz`; ids `uuid default random`.

| Table | Columns | Keys and indexes |
|---|---|---|
| `portal_settings` | `id varchar(8) = 'org'`, `default_mode`, `idle_minutes int`, `max_hours int`, `notice_choice`, `notice_based_on`, `updated_by uuid → users (set null)`, `updated_at` | PK id |
| `portal_mission_settings` | `mission_id → missions (cascade)`, `mode`, `idle_minutes int null`, `max_hours int null`, `notice_choice null` (null = organization's), `notice_based_on null`, `updated_by`, `updated_at` | PK mission_id |
| `portal_notice_texts` | `scope_key varchar(40)` ('org' or a mission id), `language varchar(16)`, `text`, `updated_by`, `updated_at` | PK (scope_key, language) |
| `portal_patient_state` | `patient_id → patients (cascade)`, `channel_choice null`, `choice_at`, `choice_via` ('bot'\|'portal'), `read_through`, `last_opened_at`, `last_doorbell_at`, `doorbell_state` ('ok'\|'blocked'), `portal_reply_at` | PK patient_id |
| `portal_sessions` | `id`, `token_hash text unique`, `patient_id → patients (cascade)`, `chat_id`, `device_label varchar(80)`, `language null`, `idle_minutes int`, `created_at`, `last_seen_at`, `last_visible_at null`, `expires_at`, `ended_at null`, `end_reason null` | idx (patient_id) where ended_at is null |
| `portal_signin_links` | `id`, `token_hash text unique`, `patient_id → patients (cascade)`, `chat_id`, `created_at`, `expires_at`, `used_at null`, `revoked_at null` | idx (patient_id) where used_at is null and revoked_at is null |
| `portal_pairings` | `id`, `code char(6)`, `browser_secret_hash`, `device_label`, `status` (pending, claimed, approved, denied, done, expired), `chat_id null`, `patient_id → patients (cascade) null`, `created_at`, `expires_at` | unique (code) where status in ('pending','claimed') |
| `portal_code_attempts` | `id`, `chat_id`, `at` | idx (chat_id, at) |
| `portal_notices` | `id`, `patient_id → patients (cascade)`, `chat_id`, `kind`, `status`, `due_at`, `first_event_at`, `event_count int`, `attempts int`, `sent_at null`, `telegram_message_id bigint null`, `error_code varchar(32) null`, `created_at` | unique (patient_id) where kind = 'doorbell' and status = 'pending'; idx (status, due_at) |
| `portal_message_meta` | `message_id → telegram_messages (cascade)`, `via`, `created_at` | PK message_id |
| `chart_changes` | `id`, `patient_id → patients (cascade)`, `occurred_at`, `actor` (ChartChangeActor), `actor_user_id → users (set null) null`, `actor_name text null` (snapshot), `via`, `target` ('patient'\|'list_item'), `target_id uuid null`, `item_kind null`, `action`, `changes json` (`{field, before, after}[]`) | idx (patient_id, occurred_at), idx (target_id); a trigger refuses UPDATE (DELETE only through the patient cascade) |

Tokens and secrets are stored as SHA-256 hex only. Pairing codes are plain (short-lived, guarded
by the attempt limit and the browser secret).

## Session cookie

- Name `fl_portal`; on https `__Host-fl_portal` (`Secure`, `Path=/`, no `Domain`). `HttpOnly`,
  `SameSite=Lax` (a tap in Telegram opens the page from another site; `Strict` would hide the
  cookie on that first load).
- Value: 32 random bytes, base64url. The database holds the hash.
- One helper reads it: `requirePortalSession(request)` in `apps/web/lib/portal/session/read.ts`
  (Phase 2). It checks `ended_at`, `expires_at`, idle (`last_seen_at` +
  `idle_minutes`) and slides `last_seen_at`; the channel is checked too (a patient no longer in
  portal or chooser mode is signed out with `mode_changed`; this is the feature's only off switch, D19).
- Pairing secret cookie `fl_portal_pair`, `Path=/api/portal/sign-in`, 5 minutes.
- Staff code never reads either cookie; portal code never reads `next-auth.session-token` or a
  Bearer token. `apps/web/app/api/portal/portalCallerChecks.test.ts` (Phase 2) fails otherwise.

## Texts (i18n)

- One file per area in `packages/shared/src/patient-portal/texts/` (`signIn.ts`, `chat.ts`, `me.ts`,
  `documents.ts`, `health.ts`, `bot.ts`, `notices.ts`, `privacy.ts`), each
  `Record<Key, Record<PatientLanguage, string>>` with `{clinic}`-style placeholders filled by
  `fillText(text, values)`.
- `portalText(area, key, language)`: the language's text, or English when that language is
  missing (only allowed while the key is listed in the file's `UNTRANSLATED`).
- Each file exports `REVIEWED: PatientLanguage[]` (languages a native speaker has read; `["English"]`
  until then). The phase that adds a key adds all eight languages.
- `texts.test.ts`: every key has English; every key has all eight or is in `UNTRANSLATED`; the
  same placeholders in every language; no text names Telegram as unsafe (a short word list:
  "hack", "unsafe", "insecure", "secure", "encrypt", "complian").
- Boilerplate notice texts (`notices.ts`): `plain` "You have a new message. Open the portal to
  read it.", `clinic` "New message from {clinic}. Open the portal to read it.", `care_team`
  "Your care team at {clinic} has replied. Open the portal to read it." Button: "Open my portal".
- `checkNoticeText(text)`: 1-300 characters after trimming; the only placeholder is `{clinic}`;
  no `http`, `www.` or `t.me`; no line with only a placeholder.

## Events and names

- Session end reasons, notice kinds, message via, change actors: the enums above.
- Care team notice for a patient message from the portal: `notifyPatientMessage` (unchanged).
- Care team notice for a patient chart change: `notificationService` type `patient_update`, text
  "<initials> updated their <area> in the portal" (no values in the text).
- Live updates for staff: unchanged (the `telegram_threads` trigger fires on every
  `addMessageToThread`).
