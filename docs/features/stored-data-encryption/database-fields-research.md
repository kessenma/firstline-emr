# PowerSync and encrypted data: research for Q13

Status: research only, nothing built. Written for Q13 of the stored-data encryption plan
(`docs/features/stored-data-encryption/plan.md`). Kyle answered the follow-up question (Q21) on
24 Dec 2026 with option b; the plan's Phases 7 to 11 build it.
Code facts were read on `main` at `a053e121` (24 Dec 2026). PowerSync docs were read on
24 Dec 2026; sources are at the end.

Kyle on Q13: "can we do some more research with the power sync docs to see how they work with
encrypted databases? I struggle to believe power sync doesn't support that?"

## Short answer

- He is right. PowerSync supports encryption in three ways: TLS in transit, an encrypted
  database on the phone, and syncing data that the app encrypted itself (end-to-end).
- Firstline already uses the second one: the phone's database is encrypted with SQLCipher.
- The plan was wrong to treat the third one as a blocker. With PowerSync's own pattern, phones
  hold a key and decrypt into local tables, so offline charts and search keep working.
- What decides the cost is not PowerSync. It is everything on the server that reads notes and
  messages: the web app, PDFs, OpenEMR, Telegram, translation and notices.
- Recommendation: encrypt free-text clinical fields (notes, messages, call transcripts) with an
  organization key that the server and signed-in phones hold. Not full end-to-end. One board
  question at the end.

## 1. What PowerSync supports

| Kind | What PowerSync says | Firstline today |
| --- | --- | --- |
| In transit | Always TLS between the app and PowerSync, and between PowerSync and the database | Phone builds connect over https only in release builds; the server hands out encrypted sync addresses in production |
| The phone's database at rest | Supported per SDK; on React Native through OP-SQLite with SQLCipher | Yes. SQLCipher through op-sqlite, key in the Keychain or Keystore |
| End-to-end (syncing ciphertext) | Supported as a pattern: the app encrypts, PowerSync syncs the encrypted values, the app decrypts in memory or into local-only tables | No. Every synced field is plain text on the server |

Details:

- PowerSync says data "is always encrypted in transit using TLS".[1] Firstline's sync service
  runs inside the same server stack as the database (`docker-compose.yaml`), so the hop that
  matters is phone to server.
- PowerSync says "the client-side database can be encrypted at rest", and that the React Native
  SDK "uses OP-SQLite, which supports encryption through SQLCipher".[1]
- Firstline does this already:
  - `apps/mobile/package.json` sets `"op-sqlite": { "sqlcipher": true }`, on
    `@powersync/react-native` 2.1.0.
  - `apps/mobile/src/services/powersync/PowerSyncService.ts` opens the database with
    `sqliteOptions: { encryptionKey }`.
  - The key is 32 random bytes made on the phone and kept in the Keychain or Keystore with
    `WHEN_UNLOCKED_THIS_DEVICE_ONLY` (`apps/mobile/src/services/EncryptionKeyManager.ts`).
  - An Android check on 24 Dec 2026 copied the database file off a test device: plain `sqlite3`
    answered "file is not a database".
- For end-to-end, PowerSync says "the encrypted data can be synced using PowerSync", then either
  decrypted in memory by the app, or "a separate local-only table can be used to persist the
  decrypted data — allowing querying the data directly".[1]
- Raw tables give full control of the local schema; one stated use is to "apply
  transformations on synced values before inserting them into your local database".[2] They
  need React Native SDK 1.31.0 or later;[2] Firstline is on 2.1.0.
- PowerSync points to an example chat app. There, "messages and rooms are stored as encrypted
  rows; mirrors expose the plaintext needed for UI".[4] Its README says message contents "are
  encrypted client-side before they leave the device, so Supabase and PowerSync cannot read
  them".[3]
- The same README is honest about the limit: "room membership, sender identifiers, and message
  timestamps stay in plaintext so the backend can authorize access and order events".[3]
- PowerSync has no built-in key management: in the example, users "unlock a per-device vault key
  with a passphrase or passkey".[3] Keys are the app's job.
- File attachments are also the app's job: PowerSync's attachment helper calls a storage adapter
  the app writes.[8] Firstline does not use that helper; its file encryption is already in the
  main plan (D1 to D10).

## 2. What the earlier plan got wrong or overstated

| Earlier text | Where | What is accurate |
| --- | --- | --- |
| "Encrypting them column by column would break offline charts and search unless phones held the key" | Q13 on the board | Phones holding a key is the normal pattern, not an exception.[1] With decrypted local tables, offline charts and search work as today |
| "Field encryption of synced columns would break offline charts and sync rules" | Plan F7 | Overstated. Sync rules here filter on ids, status and flags (below). Encrypted text passes through them untouched |
| "End-to-end encryption between staff devices. The server reads everything; that is how charts, search, sync and Telegram work." | Plan, Non-goals | Half right. Sync does not need the server to read fields,[1] and phone charts and search don't either. The web app, PDFs, OpenEMR, Telegram, translation and notices do (section 3c) |
| "The server would decrypt them for every request anyway" | Plan D9 | True when the server holds the key, and it limits what that protects. But it misses what such encryption does protect: copies of the database outside the running app (section 3) |

Sync rules today (`apps/powersync-server/config/sync-rules.yaml`):

- Every `WHERE` compares ids (`patient_id`, `user_id`, `thread_id`), the `global`, `org` and
  similar bucket names, or flags (`authorized`, `demo_space`, `status`, `scope`, `removed_at`,
  `left_at`).
- PowerSync's sync rule expressions "must operate on data available within a single
  row/document",[5] and a filter compares "a row column to a static value or a bucket
  parameter".[5] So a rule cannot filter on an encrypted value, but it can pass it through.
- The one computed value is `iif(telegram_chat_id IS NULL OR telegram_chat_id = '', 0, 1) AS
  has_telegram` (twice). It reads a chat id, not clinical text.
- So: ids, flags and any field a rule filters on stay plain. Notes, message text and transcripts
  are not used by any rule.

## 3. Options for Firstline

### Where plain text lives today

| Copy | Where | Notes |
| --- | --- | --- |
| The main database | Postgres volume | Every table |
| The sync service's storage | Database `powersync_storage` on the same Postgres server (`docker-compose.yaml`) | PowerSync keeps each bucket's history of operations, "not just the latest state of the row".[6] The HIPAA page calls it storage "where bucket data such as operation history and metadata are stored".[7] It can be rebuilt from the main database, after which every phone downloads again.[9] |
| The replication stream | Postgres WAL, read by the replication role (`apps/powersync-server/setup-database.sh` grants it `SELECT` on all tables) | |
| Backups | Object storage, or downloaded (`apps/web/lib/backup/`) | Stored backups get the storage key in the main plan; downloads have their passphrase |
| Phones | SQLCipher database | Already encrypted |

### Server-side readers of notes, messages and transcripts

Found on `main` at `a053e121`:

| Reader | Code | Reads |
| --- | --- | --- |
| Web app | API routes over Postgres (the web has no PowerSync: `apps/web/package.json`). Drizzle reads of `notes`, `note_edits`, `internal_messages`, `telegram_messages` in 16 files under `apps/web/app` and `apps/web/lib`, e.g. `app/api/patient/[id]/notes/doctor-notes`; no raw SQL reads of them | Note content, message text |
| Printable chart | `lib/export/chartPdf.ts`, `GET /api/patient/{id}/export` | Notes, transcripts, Telegram text (full PDF) |
| OpenEMR | `lib/fhir/send/notes.ts` (notes and transcripts as text documents), `lib/fhir/export/`, `lib/fhir/import/` | Note text, both ways |
| Telegram | `apps/notifications-server/handlers.go` posts patients' messages to `/api/telegram-thread/<chat>/save-message`; replies leave through the bot | Message text arrives and leaves in plain text by nature |
| Translation | `app/api/translate/route.ts` to the translation service; `telegram_messages.translated_text` | Message text |
| Message notices | `lib/notifications/patientMessageNotices.ts` (`patientMessagePreview`) | Message text, at the "full" detail level only |
| Patient portal (planned) | Tables on `main` (migration `0094_patient_portal.sql`); screens on unmerged branches | Will show patients their own record |
| Search | `app/api/patients/search/route.ts`, `lib/patient/chartAccessQuery.ts` use `ilike` on first and last names | Names only. No server search on note or message text found |
| Phone search | `apps/mobile/src/hooks/useMessagePatientSearch.ts` (`tm.text LIKE ?`), `hooks/usePatients.ts` (names) | Message text and names, offline |
| Phone writes | `apps/mobile/src/services/powersync/uploadRoutes.ts`: local changes go to the web API, not to Postgres | The server sees what the phone writes, over TLS |

### a. Today's plan: server-side secrets and files, disk encryption for the rest

What the main plan already does: files and stored backups encrypted with the server's key,
a short list of server-only secret columns, the phone's queued files, and docs on disk
encryption (Q11, Q12, Q14, Q15 decided).

- Protects: copies of the file storage and stored backups; the phone (as today).
- Does not protect: a database dump, the database volume alone, leaked database credentials,
  the sync service's storage, a compromised server.
- Cost: none beyond the plan.

### b. Encrypt free-text clinical fields with an organization key the server and phones hold

Fields, to settle in an inventory: `notes.content` (with call transcripts),
`note_edits.content_snapshot`, `internal_messages.text`, `telegram_messages.text` and
`translated_text`, `video_call_sessions.call_notes`. Possibly `patients.dashboard_notes` and
`chief_complaint` (list fields every phone holds). Names, ids, dates, status and structured
values stay plain.

How it would work:

- **Key.** One organization "record key", made by the server and kept wrapped by the server's
  key from the main plan (Q11). Each value is stored as a small envelope: key id, nonce,
  ciphertext (AES-256-GCM), the same idea as the file format in the main plan.
- **Server.** Encrypts on write and decrypts on read in one place: a Drizzle column type used
  by those columns, so the 16 reader files mostly don't change. PDFs, OpenEMR, Telegram,
  translation, notices and the portal keep working because the server can still decrypt.
- **Phones.** A signed-in phone gets the record key over TLS after sign-in and keeps it in the
  Keychain or Keystore beside the SQLCipher key (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`). It is
  deleted at sign-out and with "remove patient data" (sessions plan).
- **Sync.** PowerSync syncs the envelopes as they are; no sync rule changes. The phone decrypts:
  in the mappers for notes (no SQL search on them), and into a local-only table for message
  text, so `tm.text LIKE ?` search keeps working offline. That is PowerSync's documented
  pattern.[1][2] Local-only tables must be cleared with the rest at sign-out.[7]
- **Phone writes.** Unchanged: the phone sends plain text to the web API over TLS
  (`uploadRoutes.ts`) and the server encrypts it. Server checks on what phones send keep
  working. The phone's own pending row is plain until the server's version syncs back; the
  reader accepts both, as for files (main plan D4).
- **Names.** Stay plain. Server search is "type part of a name" (`ilike`), and a realtime
  trigger reads names (`apps/web/db/migrations/add_patient_realtime_trigger.sql`). A blind index
  (a keyed hash) only finds exact matches, so it would break that search.

What it protects:

| Someone gets | Today | With b |
| --- | --- | --- |
| A database dump or the database volume alone | Everything | Everything except the chosen text fields |
| Leaked database credentials, or the replication role | Everything | Same as a dump |
| The sync service's storage (`powersync_storage`) | Everything synced | Text fields as ciphertext, once old operations are compacted (`apps/powersync-server/compact.sh`)[6] |
| A whole copy of the server's disk with its settings | Everything | Everything (the key is in the settings), unless the key is kept elsewhere (main plan D5) |
| Control of the running server or an admin account | Everything | Everything |
| A lost phone | SQLCipher database | Same |

What it costs:

- **Order of release.** Old phone builds can't read envelopes. This is a data shape change in
  the versions plan's terms: the phone release that decrypts ships first, and the server
  starts writing envelopes only when every phone in the compatibility window can read them.
- **One download.** Encrypting existing rows rewrites them, so every phone downloads those
  tables once again. Older plain copies stay in the WAL, old backups and the sync service's
  history until those age out or are compacted; the docs must say so.
- **Rotation.** A new record key means rewriting every encrypted value, and another download.
  Do it after a leak or a lost phone that held the key, not after every departure: a phone that
  leaves already holds that data in its own encrypted database, and its key is deleted when the
  session ends (sessions plan).
- **Backups and restore.** Backups carry envelopes. A restore elsewhere needs the record key;
  the downloaded backup's passphrase must wrap it too.
- **Rough size.** About five phases: field inventory and the column type (dark, behind a
  setting); phone key delivery and decryption with the message mirror (one app release);
  background job for existing rows with compaction; rotation; docs. Larger than any one phase
  of the main plan, smaller than the file encryption as a whole.

### c. True end-to-end: the server never holds the key

Keys would live only on staff devices and in browsers, unlocked with a passphrase or passkey,
as in PowerSync's example.[3]

What it protects: the same as b, plus the stored fields stay unreadable to someone who controls
the server. In practice less than it sounds: whoever controls the server can change the web
app it serves and catch keys as staff unlock them in the browser, and Telegram messages pass
through the server in plain text anyway.

What would stop working for encrypted fields:

- **The web app** as it is: it reads through server routes and has no local database. Every
  screen with notes or messages would have to decrypt in the browser, with a key unlocked there.
- **Printable PDFs** (`lib/export/chartPdf.ts`), unless rebuilt in the browser.
- **OpenEMR** send and import of notes (`lib/fhir/send/notes.ts`, `lib/fhir/import/`).
- **Telegram**: patients' messages arrive at the server in plain text and replies leave as plain
  text. They can't be end-to-end in Firstline at all.
- **Translation** and **message notices** with previews.
- **The patient portal** (planned), which would show patients their record from the server.
- **Server checks** on what phones write.
- **People**: a new staff member needs someone who holds the key to share it with them; a person
  who loses their passphrase or passkey loses access, and an admin's two-step reset can't bring
  it back; a restore needs a key that only people hold.
- **Rough size**: a rewrite of the web app's data layer plus key sharing between people. Not
  sensible for Firstline's features.

## 4. Recommendation

- Keep the main plan as decided (a) and build it first: files and backups carry the most data.
- Then add **b** as a new phase of the encryption plan, limited to free-text clinical fields,
  shipped dark and in the order the versions plan's window allows.
- Do not build **c**. Telegram, OpenEMR, PDFs, the portal and the web app all need the server to
  read these fields, and its gain over b is small against a compromised server.
- Wording for the docs stays inside D12 of the main plan: "encrypted with a key your server
  holds", never "end-to-end".

## Proposed board question (Q21, replaces Q13)

**Title:** Encrypt notes and messages inside the database?

**Body:**

You were right: PowerSync supports encrypted data. Firstline's phones already keep their
database encrypted. PowerSync can also sync encrypted fields that phones unlock with a key, so
offline charts and search keep working. The question is who holds the key.

Recommended: notes, messages and call transcripts are stored encrypted with an organization key
that the server and signed-in phones hold. A copy of the database, its backups or the sync
service's storage then no longer shows them. Names and list fields stay readable, so search and
sorting keep working. It does not help if someone takes over the running server. Cost: about
five build steps after the file encryption, one phone release, and phones download those tables
once more.

Full end-to-end (the server never holds the key) would stop the web app, PDFs, OpenEMR,
Telegram, translation and the patient portal from working with those fields.

**Choices:**

1. Yes: notes, messages and transcripts, with a key the server and signed-in phones hold
2. Not now: keep today's plan (files, backups and server secrets)
3. Full end-to-end, accepting what stops working

## Sources

[1] https://docs.powersync.com/client-sdks/advanced/data-encryption — PowerSync docs: Data Encryption

[2] https://docs.powersync.com/client-sdks/advanced/raw-tables — PowerSync docs: Raw SQLite Tables

[3] https://github.com/powersync-community/react-supabase-chat-e2ee/blob/main/packages/e2ee-chat/README.md — PowerSync community: E2EE chat example, README

[4] https://www.powersync.com/blog/building-an-e2ee-chat-app-with-powersync-supabase — PowerSync blog: Building an E2EE Chat App with PowerSync + Supabase

[5] https://docs.powersync.com/sync/rules/supported-sql — PowerSync docs: Supported SQL with Sync Rules

[6] https://docs.powersync.com/architecture/powersync-service — PowerSync docs: PowerSync Service (buckets, bucket storage)

[7] https://docs.powersync.com/resources/hipaa — PowerSync docs: HIPAA Compliance

[8] https://docs.powersync.com/client-sdks/advanced/attachments — PowerSync docs: Attachments / Files

[9] https://docs.powersync.com/maintenance-ops/self-hosting/deployment-architecture — PowerSync docs: Self-hosting deployment architecture
