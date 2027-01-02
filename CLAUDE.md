# Firstline EMR

Monorepo: `apps/web` (Next.js), `apps/mobile` (React Native), `apps/docs` (Fumadocs, docs.firstline.care), `apps/telegram-bots` (Go), `apps/push-gateway` (Go), `apps/powersync-server`, `packages/shared`

## Area Guides

| Area | CLAUDE.md | What it covers |
|------|-----------|----------------|
| Web Admin Dashboard | [apps/web/components/adminDashboard/](apps/web/components/adminDashboard/CLAUDE.md) | Section registry, View+ViewModel pattern, contexts, API conventions |
| Mobile Admin Dashboard | [apps/mobile/src/screens/admin/](apps/mobile/src/screens/admin/CLAUDE.md) | MVVM pattern, accordion UI, AdminContext, API client |
| Web Patient Chart | [apps/web/components/patient-chart/](apps/web/components/patient-chart/CLAUDE.md) | Context-based state, accordion sections, export, care team |
| Mobile Patient Chart | [apps/mobile/src/components/patient-chart/](apps/mobile/src/components/patient-chart/CLAUDE.md) | PowerSync offline-first, tabs vs dashboard, BottomSheet gotchas |
| Web Patient Dashboard | [apps/web/components/patient-dashboard/](apps/web/components/patient-dashboard/CLAUDE.md) | Server prefetch, infinite scroll, SSE real-time, 3-level filtering |
| Mobile Patient Dashboard | [apps/mobile/src/screens/patient-dashboard/](apps/mobile/src/screens/patient-dashboard/CLAUDE.md) | PowerSync queries, device-adaptive rendering, offline mutations |
| Telegram Bots | [apps/telegram-bots/](apps/telegram-bots/CLAUDE.md) | Go container per install: patient bot, staff bot, OpenEMR auto-send |
| Push Gateway | [apps/push-gateway/](apps/push-gateway/CLAUDE.md) | Firstline's central iPhone push service (apns2), install keys, registration |
| Shared Media & Audio | [packages/shared/src/media/](packages/shared/src/media/CLAUDE.md) | Types, constants, audio utils, waveform generation |
| PowerSync Offline Sync | [apps/mobile/src/services/powersync/](apps/mobile/src/services/powersync/CLAUDE.md) | Two-token auth, sync rules, schema, upload pipeline, encryption, gotchas |
| Self-hosting Docs Site | [apps/docs/](apps/docs/CLAUDE.md) | Fumadocs static export for IT managers, MDX + meta.json sidebar, theme, static-only rules |

The cross-cutting systems (Notifications, Media & Audio, Telegram) are documented below since they span the entire monorepo. PowerSync is documented in the mobile app since that's its primary consumer.

## Docs for each feature

Files a docs page covers start with `// Docs: https://docs.firstline.care/<page>/`: read that page
before changing the feature, and keep it current afterwards (page, code list, one history line for
big changes). The rules are in [AGENTS.md](AGENTS.md) ("Docs and code stay linked") and
[apps/docs/CLAUDE.md](apps/docs/CLAUDE.md).

## Changelog

A change people notice (staff, admins or IT) gets one line under `## [Unreleased]` in
[CHANGELOG.md](CHANGELOG.md), in the right group (`Added`, `Changed`, `Deprecated`, `Removed`,
`Fixed`, `Security`, or `Upgrade notes` for steps IT takes), in the same pull request:

- [staff] [phone, web] Notes keep your draft when the app closes.

One line per feature, not per change: a follow-up or fix to something still under `[Unreleased]`
edits that line instead of adding one.

Who: `staff`, `admins` or `it`. Where: `web`, `phone`, `server`. Upgrade notes have no tags. Never
type a version or a date: the release step stamps them. Write it plainly and briefly; a security
fix gets a plain line at most. Refactors, tests and docs-only changes get no line. Check with
`bun scripts/release/changelog.ts check` (CI runs it). A change that makes phones download again
(sync rules) or needs a manual step (a dropped column) also gets an upgrade note; database changes
phones read follow "add, move, then remove"
([developers/database-and-migrations](https://docs.firstline.care/developers/database-and-migrations/)).

## Open questions go on the questions site

Questions for the maintainer go on a board of the private questions site, one board per plan,
spike or thread, with the doc's `Q<n>` ids and the default first. How: [AGENTS.md](AGENTS.md)
("Questions for the maintainer").

## Locked phone or Mac screen

A locked phone or Mac screen doesn't block device checks: unlock it with the shared Mac tools,
touch only Firstline, lock it again. How: [AGENTS.md](AGENTS.md) ("Testing on phones and
simulators").

## Demo server

One public server runs as a demo with made-up patients (`docs/features/demo-mode-plan.md`; what clients rely on is in `demo-mode-contract.md`). Every other server is untouched by this code as long as these hold:

- A server is a demo only with `DEMO_MODE=true` **and** the `demo_state` row. Ask `await isDemo()` (`apps/web/lib/demo/config.ts`), nothing else: no hostname checks, no `NODE_ENV` checks. Clients read `demo` in `/api/org/profile` (`useDemo()` on web).
- What a demo refuses is one table, `apps/web/lib/demo/policy.ts`, enforced in `apps/web/proxy.ts`. A new route under `/api/admin`, or any route that stores a file, needs a rule there (`policy.test.ts` fails otherwise). Unlisted admin routes are blocked.
- An admin section whose routes are blocked is listed in `apps/web/lib/demo/adminSections.ts`, so the dashboard shows a note instead of mounting it.
- A new table goes into `WIPE_TABLES` or `KEEP_TABLES` in `apps/web/lib/demo/resetPlan.ts` (`resetPlan.test.ts` fails otherwise). Seed data lives in `lib/demo/seed.ts`: ids from `id("<table>", "<key>")`, bump `SEED_VERSION`.
- A lookup that uses POST and runs while someone only looks around goes into `POSTS_THAT_ONLY_READ` (same file), or every visit counts as a change and forces a reset.
- Email, Telegram, push and file storage each refuse or stay silent on a demo inside their sender. Send through them, never around them.
- Patient photos and voice notes are tried on the device and never sent on a demo (web: `components/demo/demoMedia.ts`; phone: `services/demoMedia.ts`). A route that saves a message from JSON asks `messageCarriesMedia()` (`apps/web/lib/demo/mediaMessages.ts`) first.

## Notifications System

Notifications span the entire monorepo. This section is the map.

### End-to-End Flow

```
Trigger (API route or backend helper)
  → DB: notifications + user_notifications + notification_recipients
  → Out of app: lib/delivery deliverExternal() (each person's toggles + quiet hours)
      → lib/push sendAlerts() → Firstline's push gateway (Go) → APNs
      → staff bot (Telegram) for people linked to it, by routing mode or as fallback
  → Display: web NotificationsView / mobile NotificationsScreen
```

### Database Tables (`apps/web/db/schema/`)

| Table | Purpose |
|-------|---------|
| `notifications` | Central content (message, type, patientId, redirectTo) |
| `user_notifications` | Per-user read/dismiss status (junction table) |
| `notification_recipients` | Intended recipients log |
| `admin_notifications` | Admin broadcasts (announcement/alert/reminder, supports rich content: description, links, images) |
| `push_devices` | Device token registry (userId, platform, token, environment, isActive) |

**Notification types**: message, alert, profile_update_approved, profile_update_denied, profile_update_request, patient_update, system_notification, new_user_signup, specialty_no_doctors, missed_call. Each kind of notice (68) is an entry in `packages/shared/src/notifications/catalog.ts`; the developer page `apps/docs/content/docs/developers/notifications.mdx` has the full table.

**Where a tap goes (phone)**: `apps/mobile/src/utils/notifications/target.ts` (`targetFor`) decides for list taps, sheet buttons, push taps and go-links; sheets live in `components/notification-sheets/NotificationSheetHost.tsx`. Add a catalog kind first, then its test.

### Creating Notifications (Server-Side)

- **Entry point**: `apps/web/lib/NotificationService.ts` — `notificationService.send()` and friends write the in-app rows and hand off to `lib/delivery`. New code uses this; don't call `lib/push` from a route.
- **Out-of-app delivery**: `apps/web/lib/delivery/` — `deliverExternal()` applies each recipient's settings and quiet hours (`filterByPreferences`, unit-tested with `pnpm --filter web test`), then sends. Only senders with no in-app row (admin announcements) call it directly.

- **Links and kinds**: `packages/shared/src/notifications/` — one catalog entry per kind; senders take `redirectTo` from `noticeLink(kind)` (`redirectTo.guard.test.ts` fails on a written-out link). Developer page: `developers/notifications`.
- **Helper**: `apps/web/utils/notifications.ts` — `createNotificationForUser()`, `createNotificationForMultipleUsers()`
- **DB helpers**: `apps/web/lib/notification-helpers.ts` — `markNotificationAsRead()`, `getUnreadNotificationCount()`
- **Push client**: `apps/web/lib/push/` — `gateway.ts` (`sendAlerts`, `sendRing`) is the only door to the push gateway; `config.ts` (switch, key, `PUSH_TOPIC`), `registration.ts`, `status.ts`. Used by `lib/delivery` and the call routes. `guard.test.ts` fails if gateway addresses appear outside `lib/push`.

### API Routes (`apps/web/app/api/notifications/`)

| Route | Method | Purpose |
|-------|--------|---------|
| `/notifications/[userId]` | GET | Paginated notifications (skip/limit) |
| `/notifications/[id]` | PATCH | Mark as read |
| `/notifications/mark-all-read/[userId]` | PATCH | Mark all read |
| `/notifications/unread-count/[userId]` | GET | Unread count |
| `/notifications/item/[notificationId]` | GET | One notice, own rows only (404 otherwise); a push tap loads it |
| `/notifications/admin` | POST | Create admin notification (targets by accountType) |

### Push Delivery Chain

```
lib/push sendAlerts(userIds, content)
  → web reads push_devices (active ios/android rows; ios_voip for rings)
  → POST <PUSH_GATEWAY_URL>/v1/push with the install key (batches of 500)
  → gateway → APNs (per-item sent / dead / retry / refused)
  → web turns dead tokens off; retries for ~4 min, then staff bot + one admin notice
```

### Push gateway and Telegram bots

- `apps/push-gateway/` — Firstline's central push service. See [its CLAUDE.md](apps/push-gateway/CLAUDE.md)
  and `docs/features/push-gateway/contract.md`. Compose: `docker-compose.push-gateway.yml`.
- `apps/telegram-bots/` — optional per-install container, no push code. See
  [its CLAUDE.md](apps/telegram-bots/CLAUDE.md). Compose: `docker-compose.telegram-bots.yml`.

### Web Frontend (`apps/web/components/notifications/`)

- `NotificationsViewModel.ts` — `useInfiniteQuery` for paginated fetch, merges regular + admin notifications, optimistic read mutations
- `NotificationsView.tsx` — tabs (All/Unread/Read/Admin), infinite scroll, framer-motion animations
- `AdminNotificationsView.tsx` — admin broadcast list with load-more
- `notification-modals/NotificationModalRouter.tsx` — dispatches type-specific modals (NewSignupsModal, UnassignedSpecialtyPatientModal, OnboardingModal, AdminNotificationModal)

### Mobile Frontend

- `viewModels/NotificationsViewModel.ts` — same pattern as web, 2-min refetch interval, uses `getApiUrl()` + `storageUtils.getToken()`
- `screens/NotificationsScreen.tsx` — tabs (All/Unread/Read/Admin), FlatList, pull-to-refresh
- `utils/notificationRouting.ts` — `shouldOpenSheet()` (inline sheets vs navigation), `getNotificationRoute()` (React Navigation params), `getNotificationActionText()`
- `components/notification-sheets/NotificationSheetRouter.tsx` — dispatches sheets: NewSignupsSheet, UnassignedPatientSheet, OnboardingSheet, MissionUpdateSheet, AdminNotificationSheet, FeedbackAlertSheet
- `hooks/useUnreadNotificationCount.ts` — polls unread count every 2 min
- `services/PushNotificationService.ts` — APNs token registration (polls native `APNsDiagnostics` module), handles user-change re-registration, foreground/background notification handlers
- `services/APNsDiagnostics.ts` — native iOS module for entitlements, authorization status, connectivity checks
- `components/DeviceRegistration.tsx` — debug UI for force-registering device tokens with full APNs diagnostics

### Mobile Push Notification Deep Linking

Push tap → `PushNotificationService.handleNotificationTap()`:
- `message` → Messages tab
- `new_user_signup` → Admin > AdminDashboard (initialSection: newSignups)
- `profile_update_request` → Admin > AdminDashboard (initialSection: profileUpdateRequests)
- `account_approved` → no-op (WaitingRoomScreen auto-detects)
- `patient_update` / `specialty_no_doctors` → Dashboard > PatientChart (if patientId)
- Default → Notifications tab

## Media & Audio System

Media storage and audio recording/playback span both platforms. Shared types/utils live in `packages/shared/src/media/` (see [its CLAUDE.md](packages/shared/src/media/CLAUDE.md)).

### Upload Flow

```
User selects/captures file
  → API route (FormData + Bearer token)
  → storageService.upload() (apps/web/lib/storage/storage-service.ts)
  → S3 PutObjectCommand to RustFS
  → Returns { filePath, signedUrl }
  → DB record created (patientMedia, internalMessages, etc.)
```

All uploads go through the centralized `StorageService` — 7 endpoints migrated (telegram photos/audio, internal messages photos/audio/docs, patient photos, license uploads).

### Signed URL Strategy

| Layer | TTL | Notes |
|-------|-----|-------|
| S3 presigned URL | 1 hour | Generated by `storageService` |
| Web memory cache (`lib/media/media-cache.ts`) | 45 min | In-flight dedup, batch support |
| Mobile memory cache (`services/MediaService.ts`) | Session | Base64 data URIs |
| Mobile SQLite cache (`MEDIA_CACHE` table) | Indefinite | Survives app restart, explicit clear |
| Mobile failure cooldown | 60 sec | Prevents retry spam |

- **Web**: `GET /api/media/get-signed-url?filePath=...` (also supports `proxy=true` for streaming through server)
- **Mobile**: `MediaService.fetchMedia()` → three-tier cache (memory → SQLite → network)

### Audio Recording (Mobile)

- Uses `react-native-audio-api` at 16kHz mono (shared `AUDIO_SAMPLE_RATE`)
- Adaptive silence detection: calibrates on ambient noise (~1s), threshold = multiplier × ambient RMS
- Auto-stop after 3s silence, 7s no-speech, or 20s hard cap
- Returns `Float32Array` → `float32ToWavBuffer()` → WAV file → upload

### Audio Playback

- **Web**: `AudioNotePlayer.tsx` — Web Audio API + FFmpeg fallback for OGG→MP4 (Safari)
- **Mobile**: `InlineAudioPlayer.tsx` — `react-native-audio-api`, gesture-based scrubbing
- Both use shared `generateWaveform()` for visualization

### Key Upload API Routes

| Route | Purpose |
|-------|---------|
| `POST /api/patient/{id}/upload-photo` | Patient media |
| `POST /api/internal-messages/{id}/upload-audio` | Internal message audio |
| `POST /api/telegram-thread/{chatId}/upload-audio` | Telegram audio |
| `GET /api/media/get-signed-url` | Unified signed URL retrieval |

## Telegram Bot & Patient Messaging

Two purposes: (1) patient intake via bot-generated form links, (2) bidirectional doctor-patient messaging. The Go bot lives in `apps/telegram-bots/`, messaging UI in both web and mobile patient charts.

### Architecture

```
Patient ↔ Telegram ↔ Go Bot (polling) ↔ Web API routes ↔ PostgreSQL
                                                          ↕
                                              Doctor (web or mobile UI)
```

- **Go bot** (`apps/telegram-bots/`): `main.go` runs Telegram polling + health server. `handlers.go` dispatches text/photo/video/audio. `api.go` calls web backend. `storage.go` uploads media to S3
- **Bot auth**: `FIRSTLINE_SERVICE_KEY` bearer token for Go → web backend calls
- **Doctor auth**: NextAuth (web) or JWT (mobile) for doctor → web backend calls

### Patient Intake Flow

```
Patient messages bot → bot creates patient record + thread
  → patient sends /url → bot calls GET /telegram-thread/{chatId}/get-intake-url
  → generates 64-char hex token in telegram_intake_tokens table
  → bot sends link: {PUBLIC_URL}/telegram-patient/{token}
  → patient opens form in browser (apps/web/components/telegram-patient/)
  → POST /api/telegram-intake-form/{token} submits form data
  → updates patient record, tags with active mission + default hospital
  → sends thank-you message via Telegram (multi-language)
  → creates triage notification for staff
```

Token table: `telegram_intake_tokens` (token, patientId, telegramChatId, isValid, submitted, expiresAt)

### Message Flow

**Patient → Doctor**:
```
Telegram message → Go bot → PATCH /telegram-thread/{chatId}/save-message (FIRSTLINE_SERVICE_KEY)
  → INSERT telegram_messages + append to telegram_threads.messages JSON
  → INCREMENT unread_count → PostgreSQL NOTIFY → SSE to web doctors
```

**Doctor → Patient**:
```
Doctor types message → POST /telegram-thread/{chatId}/send-text (NextAuth/JWT)
  → appends signature "-- Dr. Name" (unless omitSignature)
  → POST to Telegram Bot API /sendMessage
  → INSERT telegram_messages + append to telegram_threads.messages JSON
```

### Database Tables

| Table | Purpose |
|-------|---------|
| `telegram_threads` | Thread per patient chat (chat_id, patient_id, participants, unread_count, status) |
| `telegram_messages` | Normalized messages (text, sender, type, media_url, translated_text) |
| `telegram_thread_participants` | Doctor membership in threads |
| `telegram_intake_tokens` | Secure intake form tokens (64-char hex, one per patient) |
| `patient_follow_ups` | Scheduled follow-up messages |

Message types: text, image, video, file, reply, forward, audio

### Real-Time Updates (Web)

- SSE endpoint: `GET /api/telegram-thread/realtime?chatId=...&patientId=...`
- Uses PostgreSQL LISTEN/NOTIFY via shared `pgNotificationHub` (no per-client DB connection)
- 30s heartbeat, auto-reconnect with exponential backoff (max 5 attempts)
- Hook: `useRealtimeMessages` subscribes to `thread-update` events

### Web Messaging UI (`apps/web/components/patient-chart/telegram-messages/`)

- `TelegramMessagesView.tsx` — card with header, message list, input, full-screen toggle
- `TelegramMessagesDoctorView.tsx` — doctor-private message view
- ViewModels in `view-model/`: `useMessageLoading`, `useMessageHandling`, `useMediaHandling`, `useRealtimeMessages`
- Language mismatch detection → translate-before-send dialog
- In-memory message cache with timestamps

### Mobile Messaging (`apps/mobile/src/components/patient-chart/messaging/`)

- Offline-first: reads from PowerSync (`telegram_messages` table), sends via API when online
- Hooks: `useTelegramMessagesViewModel` (main), `useTelegramMessageSending` (offline queue), `useTelegramRealtime` (polling fallback), `useTelegramTranslation`
- `TelegramMessageCache` singleton: messages TTL 5min, media TTL 30min, auto-cleanup every 5min

### Multi-Language Support

- Intake form: multi-language UI
- Post-registration messages: English, Arabic, Farsi, Pashto, Turkish, Urdu, Spanish, French (`utils/telegram/postRegistrationConfirmation.ts`)
- Doctor messaging: detects language mismatch, offers translate-before-send
- Message-level translation: `translatedText` + `isTranslated` fields, toggle per message

### Key API Routes (`apps/web/app/api/telegram-thread/`)

| Route | Method | Auth | Purpose |
|-------|--------|------|---------|
| `/{chatId}/send-text` | POST | NextAuth/JWT | Doctor sends text to patient |
| `/{chatId}/save-message` | PATCH | FIRSTLINE_SERVICE_KEY | Bot saves incoming patient message |
| `/{chatId}/get` | GET | NextAuth | Fetch thread + messages |
| `/{chatId}/get-intake-url` | GET | FIRSTLINE_SERVICE_KEY | Generate intake token for /url command |
| `/{chatId}/send-photo` | POST | NextAuth/JWT | Send photo to patient |
| `/{chatId}/upload-audio` | POST | NextAuth/JWT | Upload + send audio |
| `/{chatId}/update-translations` | PATCH | NextAuth | Translate messages |
| `/{chatId}/reset-unread-count` | POST | NextAuth | Mark as read |
| `/realtime` | GET | JWT | SSE for real-time updates |
| `/save-follow-up` | POST | NextAuth | Create scheduled follow-up |
| `/CRON/v1-chat-follow-up` | POST | FIRSTLINE_SERVICE_KEY | Cron job for follow-ups |
