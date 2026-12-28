# Built-in encryption of stored data: plan

Status: Phases 0 to 2 are on `main`; Phase 3 (existing files, and rotation) is built on
`feat/storage-p3`, waiting for Kyle's approval before `main`. Kyle answered its questions on
24 Dec 2026 (Decisions, below).
His answer to Q21 (it replaced Q13) added Phases 7 to 11: notes, messages and transcripts encrypted
with an organization key the server and signed-in phones hold. Those phases were read on `main` at
`48808543` (24 Dec 2026).
Code facts were read on `main` at `55398347` (23 Dec 2026). Standards and vendor facts were
checked on 23 Dec 2026; sources are at the end.

## Goal

Firstline encrypts what it stores with keys it manages itself, as far as that genuinely helps, and
says plainly what that protects and what it does not. Kyle on compliance Q28 chose "Plan built-in
encryption of stored files instead" and wrote: "I would like to add as much built in encryption as
I can ... This kinda security is important to me."

## Why this is needed

What Firstline encrypts itself today:

| Data | Where it is kept | Encrypted by Firstline today |
| --- | --- | --- |
| Authenticator app secrets | Database | Yes: AES-256-GCM with `TOTP_ENCRYPTION_KEY` (`apps/web/lib/totp.ts`) |
| OpenEMR connection secrets | Database | Yes: AES-256-GCM with `FHIR_CONNECTION_KEY` (`apps/web/lib/fhir/secrets.ts`) |
| Passwords, CLI tokens, codes | Database | Hashed, not encrypted (the right tool for them) |
| Patient photos, voice notes, documents, licence uploads, mission attachments, Telegram media, thumbnails | Object storage (RustFS or any S3 service) | No: left to the server's disks |
| Backups made in the admin dashboard | Object storage | No, as stored. Only the downloaded copy is encrypted, when the admin types a passphrase (Kyle on Q27: optional, with a much stronger warning) |
| Patients, notes, messages, every other table | PostgreSQL volume | No: left to the server's disks (notes, messages and transcripts: Phases 7 to 11) |
| The sync service's copy of synced rows | Its storage database (`powersync_storage` on the same Postgres server, `docker-compose.yaml`) | No: left to the server's disks |
| The phone's database | Phone | Yes: SQLCipher, key in the Keychain or Keystore, this device only (`apps/mobile/src/services/EncryptionKeyManager.ts`) |
| Photos and recordings waiting to upload, exported backups | Phone app files | The phone's own file encryption only |

The compliance mappings (`docs/features/compliance/`) tell organizations to encrypt the server's
disks. HIPAA lists encryption of stored data as an addressable specification (45 CFR
164.312(a)(2)(iv)). A proposed change to the HIPAA Security Rule (6 Jan 2025, not final) would make
it required (compliance plan F12).

## What this protects, and what it does not

The core of the plan. Docs and site text must stay inside this table.

| Someone gets | Today | After this plan (default key setup) |
| --- | --- | --- |
| A copy of the file storage, its access keys, or its web console | Every file | File paths (they hold patient record ids, not names), sizes and dates. No contents |
| A backup file kept in the file storage | Every record | Nothing readable without the server's key |
| A downloaded backup file | Every record, unless a passphrase was used | Same as today: the passphrase protects it (it leaves the server, so the server's key must not be needed to restore elsewhere) |
| The database volume alone, a database dump, or leaked database credentials | Everything in it | Everything except the server-only secrets (D9) and, after Phase 10, notes, messages, transcripts and the other free-text fields (D13) |
| The sync service's storage (`powersync_storage`) | Everything synced | After Phase 10 and a compaction: the D13 fields only as ciphertext |
| A whole copy of the server's disk, with Coolify's settings | Everything | Everything: the key is in Coolify's settings on the same disk. Only a key kept elsewhere (D5 options) changes this |
| Control of the running server, or an admin's account | Everything | Everything. The app must decrypt to work. Encryption at rest does not help here; access rules, two-step sign-in, sessions and audit records do |
| A lost or stolen phone | The encrypted database while locked; queued files under the phone's protection | Same, and queued files are also encrypted with the phone's key (D10) |

Honest summary for the docs: "Files and backups are encrypted with a key your server holds. This
protects copies of the storage and backups. It does not protect against someone who controls the
running server." After Phase 10, add: "Notes, messages and call transcripts are also stored
encrypted, with a key your server and signed-in phones hold."

## Options looked at

| Option | Covers | Cost | Verdict |
| --- | --- | --- | --- |
| Encryption by the storage service (S3 server-side encryption) | That provider's disks | Depends on the provider; the provider decrypts for anyone holding the access keys; not available the same way on every S3 service. RustFS's support not verified | No: does not protect a leaked access key or a copied bucket |
| Encryption in Firstline before upload (envelope encryption) | Any S3 service, copies, the console, leaked access keys, backups in storage | Files must be read through the app (D3); a key to keep | **Yes**, the main piece |
| Transparent encryption inside PostgreSQL | The database files | Community PostgreSQL has none; its docs point to file-system or block encryption and `pgcrypto` | Not available |
| Field encryption of columns | Chosen columns, even in a database copy and the sync service's storage | Synced columns reach phones as ciphertext, so phones need the key and decrypt locally (PowerSync's documented pattern); no server search or sorting on them; the server holds the key | Server-only secrets (D9, Phase 5); free-text clinical fields with an organization key (decided, Q21; D13 to D21, Phases 7 to 11) |
| Disk or volume encryption (cloud provider disk encryption, LUKS) | Everything on the disk, including the database and the sync service's storage | Outside the app; unlocking after a reboot needs a key from somewhere | Guidance in the docs (decided, Q14) |

Answer to Kyle's ask: the most built-in encryption that helps is envelope encryption of every
stored file and stored backup, a few encrypted columns, and the phone's queued files. The database
as a whole is best covered by disk encryption, which the docs explain (Q14).

## Outcome we want

- Every file Firstline stores is encrypted before it reaches the storage service, each with its own
  data key, wrapped by the server's key.
- Files are read through the app, so old and new clients load them the same way.
- Existing files are encrypted by a background job after the update.
- Backups kept in storage are encrypted by default; the downloaded copy keeps its optional
  passphrase.
- The server's key is made by the installer, shown as a fingerprint in Server Setup, and can be
  rotated.
- A short list of columns is encrypted; everything else is documented as covered by disk encryption.
- The phone encrypts files waiting to upload.
- Notes, messages, call transcripts and the other free-text clinical fields are stored encrypted with
  an organization key that the server and signed-in phones hold (Q21). Names and the fields used to
  search, sort or route sync stay plain.

## Non-goals

- End-to-end encryption where the server never holds the key (option c of the
  [research](database-fields-research.md); not chosen on Q21). Sync and phone charts would not need
  the server to read fields, but the web app, PDFs, OpenEMR, Telegram, translation and notices do.
- Server search inside note or message text. There is none today; adding one later needs its own
  design, because the database can no longer read those fields.
- Hiding file sizes, dates or paths.
- Protecting against a compromised running server (table above).
- Changing how passwords, codes and tokens are stored (they are hashed).
- Changing the downloaded backup's passphrase rule (Q27 decided it).

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | All web uploads go through `storageService.upload` (seven endpoints migrated, per `CLAUDE.md`); one importer writes to S3 directly | `apps/web/lib/storage/storage-service.ts`, `apps/web/lib/fhir/import/store.ts` | The seam exists. Phase 0 moves the importer onto it |
| F2 | The notifications server writes Telegram media to the same bucket itself and makes its own signed links | `apps/notifications-server/storage.go` (`PutObject`, `PresignGetObject`) | The file format must be written and read in Go too (D7) |
| F3 | Browsers and phones load files through storage-signed links (1 hour) answered by the storage service, not the app; the web can also stream through the app (`proxy=true`) | `GET /api/media/get-signed-url`, `apps/web/lib/storage/mediaProxy.ts`, `apps/mobile/src/services/MediaService.ts` | Encrypted objects cannot be served by the storage service. Reads must go through the app (D3) |
| F4 | Object paths group a patient's files under the patient's id (`${env}/patient-photos/${patientId}`), and deleting a patient deletes by that prefix | `storage-service.ts` (`deleteByPrefix`) | Paths stay as they are; the "what a copy reveals" table says ids, sizes and dates remain visible |
| F5 | Server backups are written through the same storage service | `apps/web/lib/backup/parts/server.ts` | Once uploads are encrypted, stored backups are too, with no backup-specific code |
| F6 | The two existing keys are read as "64 hex characters, or any random string of 32+ characters hashed with SHA-256", so installer-made alphanumeric values work | `lib/totp.ts` (`deriveTotpKey`), `lib/fhir/secrets.ts` | The new key is read the same way |
| F7 | Synced tables reach phones through the replication stream; the sync rules filter on ids and flags only, never on note or message text | `apps/powersync-server/config/sync-rules.yaml`, `apps/mobile/src/services/powersync/CLAUDE.md` | Encrypted text columns can pass through sync; phones then need the key to decrypt into local tables. Earlier drafts said this would break offline charts and sync rules; that was overstated ([research](database-fields-research.md), section 2) |
| F8 | The phone database key is stored "when unlocked, this device only" | `EncryptionKeyManager.ts` | The phone's file key uses the same setting (D10) |
| F9 | Files queued on the phone and recordings live in app files | `apps/mobile/src/services/patientPhotoQueue.ts`, `apps/mobile/src/utils/audioFileUtils.ts` | Phase 6 |
| F10 | The sync rules list `chief_complaint` and `dashboard_notes` among the patient columns they send, but no rule filters on them or on any note or message text | `apps/powersync-server/config/sync-rules.yaml` | Encrypted values pass through the rules unchanged; no rule changes |
| F11 | The phone searches patient messages in SQL (`tm.text LIKE ?`); every other phone `LIKE` is on names, email, Telegram chat id, city, country or specialties | `apps/mobile/src/hooks/useMessagePatientSearch.ts`, `hooks/usePatients.ts`, `db/specialtySql.ts` | Message text needs a decrypted copy on the phone for search (D18); the others stay plain |
| F12 | Server text search uses `ilike` on names, e-mails and fixed notice phrases only | `apps/web/app/api/patients/search/route.ts`, `app/api/admin/GET/central-notifications/route.ts` | No server search is lost |
| F13 | The web patient table translates `chief_complaint` live through the translation service, and `dashboard_notes` is edited in place there | `apps/web/components/patient-dashboard/hooks/use-patient-table.ts`, `apps/web/components/patient-dashboard/utils/column-definitions.tsx` | Both read through server routes that can decrypt; no change for the web |
| F14 | Note content is a JSON column holding several note shapes, call transcripts included | `apps/web/db/schema/notes.ts` (`content`), `note_edits.content_snapshot` | The envelope is stored as a JSON string in those columns (D15) |
| F15 | Server backups read every table with a raw `SELECT *` | `apps/web/lib/backup/backupGenerator.ts` | Backups copy envelopes as they are; the record key must travel with them (D21) |
| F16 | Phone writes go to the web API, not to Postgres | `apps/mobile/src/services/powersync/uploadRoutes.ts` | The server encrypts what phones send; phones never need to encrypt (D19) |

## Architecture decisions

- **D1. Envelope encryption, a data key per file.** Each stored file gets a fresh random 256-bit
  data key. The file is encrypted with it (AES-256-GCM); the data key is encrypted ("wrapped") with
  the server's key-encryption key and kept in the file's own header with the key's id. This is the
  envelope pattern AWS KMS and the OWASP Cryptographic Storage Cheat Sheet describe (a DEK encrypts
  the data, a KEK encrypts the DEK, the KEK is stored apart). Rejected: one data key per
  organization (a Firstline server is one organization, so that would be one key for everything,
  no better than using the KEK directly, and no way to destroy a single file's key).
- **D2. A small, written file format, in chunks.** Header: magic bytes, format version, key id,
  wrapped data key, a random nonce prefix. Body: 64 KiB chunks, each sealed with AES-256-GCM; the
  nonce is the prefix plus the chunk number, and the last chunk is marked, so chunks cannot be
  reordered, dropped or cut off (the "STREAM" construction that Google Tink's streaming AEAD and
  the age format also use). The object's path is bound in as associated data, so a file cannot be
  swapped for another. Chunks let the app stream and answer range requests (audio and video
  seeking) without decrypting whole files. AES-GCM is what the platform libraries of Node and Go
  provide and what ASVS V11.3.2 names; NIST SP 800-38D §8.3 caps one key at 2^32 encryptions with
  random nonces, far above the number of files a server wraps, and rotation (D6) resets it.
  Rejected: age itself (its payload cipher, ChaCha20-Poly1305, is not NIST-approved; HHS's
  data-at-rest guidance points to NIST, so AES-GCM keeps that story simple) and storage-side
  encryption (Options).
- **D3. Files are read through the app.** `GET /api/media/get-signed-url` keeps its shape but
  returns an app-signed link: an opaque, 1-hour ticket for one file, answered by a streaming route
  that decrypts and supports `Range`. Old phone builds keep working because they load whatever link
  they are given. Same exposure as today's storage links (a link works for its hour for whoever has
  it). Cost: file bytes now pass through the web container; AES-GCM is cheap on servers with AES
  instructions, but bandwidth through the web app grows by what the storage service used to serve.
- **D4. The reader accepts both.** No magic bytes means a plain file from before; it is served as
  is. So the switch can happen gradually and a half-finished background job is harmless.
- **D5. Where the server's key lives.** Default: `FIRSTLINE_STORAGE_KEY`, an environment variable of
  the web app and the notifications server, made by the installer and read like the existing keys
  (F6). Server Setup shows its fingerprint and a "keep a copy offline" step; the docs give a
  printable key card. Two optional places for organizations that want the key off the server's
  settings: a key file (`FIRSTLINE_STORAGE_KEY_FILE`, e.g. a Docker secret or a separate volume),
  and later an outside key service (AWS KMS, HashiCorp Vault) that wraps and unwraps data keys
  (decided, Q11). Only the outside service makes "a whole copy of the server's disk" stop
  revealing files.
- **D6. Rotation.** A new key becomes `FIRSTLINE_STORAGE_KEY`; the old one moves to
  `FIRSTLINE_STORAGE_KEY_PREVIOUS`. Both are loaded; new files use the new one. A background job
  rewrites each file's header with the data key wrapped by the new key (the chunks are unchanged,
  but storage objects cannot be edited in place, so each file is uploaded again). When the job
  reports zero files on the old key, the old key can be removed. Rotate after a suspected leak, or
  every few years (NIST SP 800-57 Part 1 on key lifetimes).
- **D7. The same format in Go.** The notifications server writes and reads the format with Go's
  standard library. One written spec and a cross-language test (a file written by each side is read
  by the other) keep them equal. Test values are computed when the test runs, never stored as long
  literals.
- **D8. Existing files are encrypted after the update (decided, Q12).** A resumable background job
  walks the bucket, skips files that already have the header, encrypts the rest and replaces them.
  It runs slowly enough not to disturb clinic hours, and Server Setup shows its progress.
- **D9. Server-only secrets (Phase 5).** Phase 5 starts with an inventory of columns that hold
  secrets or contact details, never sync to phones and are never searched or sorted on, and
  encrypts those with the same envelope (one data key per column family, wrapped by the server's
  key). Today's authenticator and OpenEMR encryption stay as they are. Notes, messages and
  transcripts are D13 to D21 (decided, Q21). Names stay plain: server search finds part of a name,
  which an encrypted or hashed name can't do.
- **D10. Phone files (decided, Q15).** Files waiting to upload (photos, recordings) are encrypted with a per-device
  file key kept in the Keychain or Keystore with the same "when unlocked, this device only" setting
  as the database key, kept out of the phone's own backups, and deleted after upload. The media
  cache is already inside the encrypted database.
- **D11. Losing the key loses the files.** The web app refuses to start uploads when encrypted files
  exist and no key that opens them is set, and says why in Server Setup and the deploy log, instead
  of writing files nobody can read. Restoring a server needs the database, the storage and the key
  together; the backups page says so.
- **D12. Plain wording only.** Docs say "encrypted at rest with a key your server holds". Never
  "end-to-end", never a compliance claim (`apps/docs/CLAUDE.md`).

Notes, messages and transcripts (decided, Q21):

- **D13. Which fields.** Free text that people write about a patient's health or with the patient,
  and that no code searches, sorts, filters or routes sync on. The list and the reason for each
  field are under [Field list](#field-list-q21). Names, contact details, ids, dates, status, codes
  and structured values stay plain. A new free-text column is added to the list in the pull request
  that adds it.
- **D14. One organization record key.** A random 256-bit key, made when an admin first turns the
  feature on, stored only wrapped by the server's key (`FIRSTLINE_STORAGE_KEY`, D5) in a new
  server-only table (id, wrapped key, created, retired). Server Setup shows its fingerprint. It
  needs Phase 2's key; without it the switch is not offered. Rejected: a key per patient (it would
  allow erasing one patient's text by deleting a key, but phones would hold thousands of keys).
- **D15. One value format.** Each encrypted value is a short text envelope: a prefix and version,
  the key id, a random nonce, and the AES-256-GCM ciphertext with its tag. The table, column and
  row id are bound in as associated data, so a value can't be copied to another row. JSON columns
  (F14) store the envelope as a JSON string. A value without the prefix is plain and is read as it
  is (the same rule as D4 for files), so old rows, rows a phone wrote offline and a half-finished
  job are all harmless.
- **D16. The server's read and write path.** A Drizzle column type used by every D13 column:
  values are encrypted on write when the switch is on, and decrypted on read always. The web reads
  these tables through Drizzle in its API routes, so PDFs, OpenEMR, Telegram, translation, notices,
  the patient portal and backups keep working (Phase 8 tests each). A guard test fails when raw SQL
  outside the column type reads a D13 column; the backup's `SELECT *` (F15) is on its allow-list
  because it copies envelopes as they are.
- **D17. The key on phones.** After sign-in, and at app start while signed in, the phone asks the
  server for the record keys (the current one, and the previous one during a rotation) over TLS.
  It keeps them in the Keychain or Keystore beside the database key, with the same "when unlocked,
  this device only" setting (`apps/mobile/src/services/EncryptionKeyManager.ts`). When the session
  ends (sign-out, an admin ending it, or its time limit; sessions plan), the phone deletes the keys
  and clears its decrypted tables (D18). The encrypted rows stay, as the local database does today
  (sessions plan F7), and the decrypted tables are rebuilt at the next sign-in without a download.
  Rejected: wrapping the key for each device with a device key pair (more moving parts; TLS and the
  session already gate who gets it). Revisit with an outside key service (D5).
- **D18. Decrypted tables on the phone, as in PowerSync's E2EE example.** The synced tables keep the
  envelopes. One watcher decrypts new or changed rows into local-only tables (`localOnly: true`,
  never uploaded) that hold the row id and the decrypted fields; screens and SQL searches (F11) read
  those. The phone schema already has local-only tables (`apps/mobile/src/db/powerSyncSchema.ts`).
  The phone database is SQLCipher-encrypted, so the decrypted copies are encrypted at rest
  as today. Rejected for now: PowerSync raw tables. Their sync statements take synced columns as
  SQL parameters, so decrypting on the way in would need a decrypt function inside SQLite, and raw
  tables need migrations written by hand. Phase 9 starts with a spike on whether op-sqlite can
  register such a function; if it can, raw tables may be simpler and the phase says so before
  building. Also rejected: decrypting only in the row mappers, because SQL search can't see those
  values.
- **D19. Phones write plain text to the server.** Unchanged: local changes go to the web API over
  TLS (F16) and the server encrypts them. The phone's own pending row is plain inside its
  encrypted database until the server's version syncs back (D15 reads both).
- **D20. The switch and the release order.** Server Setup gets **Encrypt notes and messages**, off
  by default. It can be turned on only when every phone build the server still serves can read
  envelopes, which the versions plan's window decides ([Release order](#release-order-q21)). Turning
  it on starts the job for existing rows (Phase 10). Turning it off stops new envelopes; existing
  ones stay readable.
- **D21. Rotation, leavers and backups.** Rotate the record key after a leak, or after a lost phone
  that held it and can't be reached, not after every departure: a person who leaves is signed out
  (sessions plan), and the phone deletes the keys at its next contact (D17). A rotation makes a new
  key, re-encrypts every value in batches (phones download those tables again), keeps the old key
  until no value uses it, then retires it. Stored backups carry the envelopes and the wrapped
  record keys, so a restore needs the server's key, as D11 already says for files. A downloaded
  backup carries the record keys inside its passphrase encryption, so it restores elsewhere
  without the server's key (Q27's rule); without a passphrase it is readable, as today.

## File format

```
magic "FLE1" | version 1 | key id (8 bytes) | wrapped data key (12-byte nonce, 32-byte key, 16-byte tag)
| nonce prefix (7 bytes) | chunk 0 | chunk 1 | ... | last chunk
chunk = AES-256-GCM(data key, nonce = prefix || chunk number (4 bytes) || last flag (1 byte),
                    associated data = object path, 64 KiB of the file) + 16-byte tag
```

Built as drafted (`apps/web/lib/storage/fileCrypto.ts`, `apps/notifications-server/filecrypto`):

- The header is 80 bytes. The data key is wrapped with AES-256-GCM under the server's key; the
  associated data of the wrap is the header's first 13 bytes (magic, version, key id), so a header
  can't be moved to another key id or version.
- The key id is the first 8 bytes of HMAC-SHA256(server key, "firstline storage key id"): it names
  the key without revealing it. Server Setup and the installer show it as four groups of four hex
  digits (the fingerprint).
- Every file has at least one chunk (an empty file is one empty last chunk), and exactly one chunk
  carries the last flag, so a cut-off copy fails instead of opening short. Chunk numbers stop
  reordering; the object path as associated data stops a file opening under another path.
- The stored object also carries the metadata `firstline-encryption: fle1`, so a size check (HEAD)
  gives the plain size without reading the file; readers still decide by the magic bytes (D4).
- The server's key: 64 hex characters are the key; any other value of 32 or more characters is
  hashed with SHA-256, as `TOTP_ENCRYPTION_KEY` is read, because values Coolify makes are
  alphanumeric.

### Spike result (24 Dec 2026)

Measured on an Apple Silicon laptop (M-series, AES instructions), 100 MB of random bytes, scripts
kept outside the repo:

| | Seal | Open (whole, streamed) | 1 MB range from the middle | Stored size |
| --- | --- | --- | --- | --- |
| Node 26 | 1512 MB/s | 3502 MB/s | 0.3 ms, reads 1 MB + 256 bytes of chunks | +25,680 bytes (80 + 16 per 64 KiB) |
| Bun 1.4 | 1834 MB/s | 4428 MB/s | 0.2 ms | same |
| Go 1.27 (module at 1.23) | 5482 MB/s | 3878 MB/s | 0.2 ms | same |

- A file written by either side opens on the other: `fileCrypto.cross.test.ts` builds the Go
  helper (`cmd/flecross`) and checks both ways, a range, a cut-off file and both setting forms.
  It is skipped where Go isn't installed.
- Memory: the storage service stored a 200 MB file from a stream and read it back whole, slowly
  and as a range against a real local object store with this process's memory peaking under
  100 MB (RSS), so a file is never held whole. Through the app on a local stack (`next dev`), a
  50 MB upload and download each passed with the dev server's memory moving by 0.5 to 0.9 GB at
  peak, against 0.0 to 0.7 GB for the same requests on `main` (dev server numbers are noisy).
  Upload routes read the whole upload into memory on `main` already; sealing it adds one copy of
  its size. A Range answer reads only the header and the chunks it covers.
- Not measured: the test server (the 100 MB run above is local), and Safari's audio player
  (Range answers were checked byte for byte with requests; Phase 1's browser checks still hold
  because the answer is the same bytes).

Cost: about 0.04% more storage; encryption is not the bottleneck at these speeds (the network and
the storage service are).

## Field list (Q21)

Read on `main` at `48808543`. "Used by code" means search, sorting, a filter or a sync rule
`WHERE`, on the server or the phone. Phase 7 re-checks each row before the column type is applied.

| Field | What it is | Used by code | Decision |
| --- | --- | --- | --- |
| `notes.content` | Every note shape, including call transcripts the phone writes (`apps/web/db/schema/notes.ts`) | No: notes are ordered by `date`, synced by `patient_id` | Encrypt |
| `note_edits.content_snapshot` | A copy of the note at each edit | No | Encrypt |
| `video_call_sessions.call_notes` | Notes typed during a video call | No | Encrypt |
| `internal_messages.text` | Messages between staff | No | Encrypt |
| `telegram_messages.text`, `translated_text` | Patients' messages and their translation | Phone search (F11) | Encrypt; the search reads the decrypted table (D18) |
| `patients.dashboard_notes` | "Additional Notes": free text edited in place in the web patient table, shown in the phone's tablet list and the chart's notes tab (`apps/mobile/src/components/patient-chart/notes/NotesView.tsx`) | No: the web column has no filter, the phone column is not sortable | Encrypt |
| `patients.chief_complaint` | A short free-text reason for the visit, typed at intake (web and phone forms, CSV import, the Telegram intake form, drafts) and shown in patient lists; the web table translates it live (F13) | No: the phone column is `sortable: false` (`apps/mobile/src/components/tablet/tabletTableColumns.ts`), no filter, no sync rule `WHERE` | Encrypt |
| `patients.diagnosis`, `pmhx`, `pshx`, `famhx`, `allergies`, `current_meds`, `prev_meds`, `other_drugs` | Free-text history fields of the patient record | None found | Encrypt |
| `patient_drafts`: `chief_complaint`, `allergies`, `current_meds`, `pmhx`, `pshx`, `famhx` | Copies of the fields above in unfinished drafts | No | Same as the field each one copies |
| Free-text notes on structured records: `note` and `reason_text` (`apps/web/db/schema/encounters.ts`), `note` (`patientListItems.ts`), `partial_rx_notes` and `cancellation_reason` (`patients.ts`) | Comments people type next to structured data | None found | Encrypt |
| Names, e-mail, phone numbers, Telegram ids, date of birth | Who the patient is | Server `ilike` on names (F12); phone `LIKE` on names, e-mail, Telegram chat id (F11); the realtime trigger sends names | Plain |
| City, country, language, hospital, status, priority, specialties | List, filter and routing fields | Phone `LIKE` on city, country and specialties (F11); sortable list columns | Plain |
| Codes and structured values: `icd10`, `diagnosis_cat`, code columns, observation values, list item `text`, medication text, dosage | Structured data that OpenEMR mapping and duplicate checks compare | Matching and mapping | Plain in this plan |
| `notifications.message` | In-app notice text | `ilike` on fixed phrases (F12) | Plain; Phase 8 checks that no notice copies note or message text into it |

## Release order (Q21)

Old phone builds would show an envelope as gibberish. The versions plan's window (one release:
current and previous data shape, its D3) sets the order. With today's shape called S:

| Step | Phone | Server | What older phones see |
| --- | --- | --- | --- |
| Release N | Reads envelopes (Phase 9); states shape S+1, works with servers of shape S | Phases 7 and 8 shipped; states shape S+1, still serves phones of shape S; the switch is not offered | Nothing changes |
| Release N+1 | Same | Oldest phone shape it serves becomes S+1; the switch is offered (D20) | Builds from before release N get the "update the app" screen |
| Switch on | Decrypts as rows arrive | Encrypts new values; the job rewrites old rows (Phase 10) | Not served |

Needs the versions plan's Phase 1 (the window) on `main` first, and the sessions plan's phone
phase (session end on the phone) for D17. While Kyle is the only tester, a release may declare a
clean break instead (versions plan D3); the order above is the default.

## Flows

```
upload:  route -> storageService.upload -> new data key -> encrypt in chunks -> PUT object (header + chunks)
read:    client -> get-signed-url -> app-signed link -> streaming route -> GET object
         -> plain? pass through : unwrap data key with the key named in the header -> decrypt chunks
            (only the chunks a Range asks for) -> answer with the stored type
rotate:  set new key, old to _PREVIOUS -> job rewrites headers -> "0 files on the old key" -> remove old
migrate: job lists objects -> header present? skip : encrypt and replace -> progress in Server Setup

fields (Q21):
write:   route -> Drizzle column type -> switch on? envelope with the record key : plain -> Postgres
read:    Postgres -> column type -> prefix? unwrap the record key named in it, decrypt : as is -> route
phone:   sign-in -> record keys from the server -> Keychain/Keystore
         sync -> envelopes in synced tables -> watcher decrypts -> local-only tables -> screens, search
         session ends -> keys deleted, local-only tables cleared
```

## Admin and IT experience

- **Server Setup → Encryption**: key fingerprint, where the key comes from (setting, file, outside
  service), files encrypted / not yet / on the previous key, the background job's progress, and the
  "keep a copy of the key offline" step. Nothing here shows or edits the key (secrets stay in env).
  After Phase 10 it also shows the record key's fingerprint, the **Encrypt notes and messages**
  switch (with why it is not offered yet, when it isn't), rows encrypted / not yet, and the phone
  builds of active sessions that can't read envelopes (from the sessions plan's app version).
- **Admin dashboard → Database Backups**: a line saying stored backups are encrypted with the
  server's key, and that the downloaded copy needs its own passphrase to be restorable elsewhere.
- **Docs**: the table "What this protects, and what it does not", the key card, rotation steps, and
  disk encryption guidance for the database volume.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Key not set on a server with encrypted files | Uploads refused with a clear message; plain files still served (D11). Built as: refused whenever no key is set, encrypted files or not, so no install stores plain files after the update | 2 |
| Key set but wrong | Same, with "the key does not open these files". Built as: once this process meets a stored file naming a key it doesn't have, writes are refused until a restart with the right key; a file damaged or moved to another path doesn't count | 2 |
| Notifications server has no key | It refuses to store Telegram media and says so in its health answer; the web app shows it in Server Setup | 2 |
| Restore on a new server | Needs the key too; the backups page and the setup wizard say so; a downloaded backup with a passphrase does not need it | 4 |
| Patient deleted | Deleting by prefix is unchanged; with per-file keys, a file copied elsewhere before deletion is still unreadable without the server key | 2 |
| Telegram sending a photo by link | Telegram fetches the app-signed link; the server must be reachable from the internet, as storage links needed to be. Where it is not, send the bytes instead of a link | 1 |
| Thumbnails | Made from the decrypted original and stored encrypted like any file | 2 |
| Browser PDF viewer and audio seeking | Range requests answered by decrypting only the needed chunks; checked in Safari, Chrome and Firefox | 1, 2 |
| Background job interrupted | Resumable; a half-written replacement is never visible because the upload replaces the object only when complete | 3 |
| Very large files | Streamed chunk by chunk, never held whole in memory | 2 |
| Demo server | Uses the same code with its own key; demo media is not stored anyway | 2 |
| Both `FIRSTLINE_STORAGE_KEY` and `FIRSTLINE_STORAGE_KEY_FILE` set | Neither is used: Server Setup says "keep one", writes are refused | 2 |
| Web app and notifications server hold different keys | Server Setup's notifications check shows both fingerprints; files each writes still open only where that key is set | 2 |
| Thumbnail of a plain file stored before | Made from the plain original and stored encrypted | 2 |
| Phone queued file after the key is lost (app reinstalled) | The file cannot be read; the queue reports it as lost, as for any queued file whose database was reset | 6 |
| External S3 service with its own versioning | Older plain versions stay in the provider's history; docs say to expire old versions after the job | 3 |
| Switch turned on while a session runs an older phone build | Not possible: the switch waits for the window (D20); Server Setup lists the builds still in use | 10 |
| A value whose key id the phone doesn't have (rotation while offline) | The phone fetches the keys at its next contact; until then the screen says the note can't be shown yet. It never shows ciphertext | 9, 11 |
| A value that fails to decrypt (damaged, or moved to another row) | Same placeholder on the phone; the server logs the table, column and row id (never the value) and the reader returns an error for that field only | 8, 9 |
| A phone writes offline, then the server encrypts | The pending row is plain in the phone's encrypted database until the server's envelope syncs back (D19) | 9 |
| Telegram message arrives with the switch on | Stored encrypted; Telegram itself still carries it in plain text, by nature | 8 |
| Translation stored | `translated_text` is encrypted like the original | 8 |
| Plain copies left after the job | The sync service's history is compacted after the job (`apps/powersync-server/compact.sh`); the database's write-ahead log and older backups keep plain copies until they age out, and the docs say so | 10 |
| Restore on a server with another storage key | Refused with "this backup's record key needs the server key it was made with"; a downloaded backup with its passphrase restores anywhere (D21) | 11 |
| Signed out while offline | Keys and decrypted tables are deleted on the phone at sign-out even without a connection | 9 |
| Demo server | Same code; the new table is listed in the demo reset plan (`apps/web/lib/demo/resetPlan.ts`, whose test fails otherwise) | 7 |

## Phases

Smallest useful first: nothing is encrypted until Phase 2, but Phases 0 and 1 make it a one-line
switch.

### Phase 0: one door to storage (no behaviour change)

- [x] Move `apps/web/lib/fhir/import/store.ts` onto `storageService`. A guard test fails when a file
      outside `lib/storage/` sends `PutObjectCommand` or `GetObjectCommand`.
      Built: the import store, the Server setup bucket check (`lib/server-config/checks.ts`) and
      the licence key script (`scripts/migrate-license-keys.ts`) go through `storageService`;
      three unused copies of old upload routes are gone. The guard is
      `apps/web/lib/storage/storageDoor.guard.test.ts`: it fails on an import of the S3 client
      packages or a command name outside `lib/storage/` (tests may name commands, not import the
      packages); its allow-list is empty.
- **Done when:** the guard passes with an allow-list of zero; existing storage tests pass.

### Phase 1: files are read through the app

- [x] Streaming route with app-signed tickets and `Range`; `get-signed-url` returns those links;
      profile pictures signed in the session use them too.
      Built: `GET`/`HEAD /api/media/file/<ticket>/<name>` (`lib/storage/fileLinkRoute.ts`). A
      ticket is one key and an expiry, HMAC-SHA256 under a key derived from `NEXTAUTH_SECRET`
      (`lib/storage/fileLinks.ts`), so no new setting. `storageService.getSignedUrl` and upload
      answers return these links; the media route also accepts them (the key they name, checked
      against the owner rule). Ranges are read from storage as ranges; type and disposition
      follow `lib/storage/fileResponse.ts`. Telegram gets a fresh link when a file is sent; the
      stored message row keeps its address shape. Backup downloads read storage directly. The
      page content policy lists the server's own address instead of storage's.
- [x] Docs: `services/object-storage`, `developers/security-model`.
- **Done when:** on a local stack, every kind of stored file opens in the web, in a released phone
  build and in Telegram; seeking works in audio and video; the storage service's own address is no
  longer handed to clients.

### Phase 2: new files are encrypted

- [x] The spike above, then the format in `apps/web/lib/storage/` and in the notifications server;
      `FIRSTLINE_STORAGE_KEY` (and `_FILE`); the installer makes the key; Server Setup section; the
      refuse-without-key rule.
      Built on `feat/storage-p2`: every write through `storageService` (uploads, small writes,
      streamed writes, copies, backups stored in parts) is sealed with a new data key for its
      path; every read opens sealed files and passes plain ones through (D4), whole, from an
      offset or as a range of chunks. The key is read once (`lib/storage/storageKey.ts`); without
      one, or while this process has met a stored file whose key it doesn't have, every write
      throws `StorageKeyRefusedError`, which routes answer as a 503 with a sentence naming the
      setting (through `demoBlockedResponse`, which every storing route already calls). The
      notifications server loads the same key; without it Telegram photos, videos and voice
      messages are not stored, the chat gets a line saying so, and `/health` reports
      `storage_key` (advisory: it never makes the server unhealthy) with the fingerprint. Server
      Setup shows a "File encryption key" check with the fingerprint, notes files made with
      another key, and compares the notifications server's fingerprint. `docker-compose.yaml`
      gives both services `${SERVICE_PASSWORD_64_STORAGEKEY}` (Coolify makes it); the installer
      prints the fingerprint and writes the key to its root-only summary for a printed copy.
- [x] Docs: `self-hosting/security-checklist` (new key row), `self-hosting/running-your-server`,
      `leadership/data-and-privacy` (where data is kept), `self-hosting/backups`; and
      `self-hosting/updating` (what an existing install sees).
- **What an existing install sees on the update** (Coordinating with, Versions plan: refuse
  uploads, never stop the app): an install made from `docker-compose.yaml` on Coolify gets the key
  made by Coolify on the redeploy that brings this update, so uploads go on and new files are
  encrypted; the admin's one step is to keep a copy of the key offline. An install that sets its
  own variables (the split compose files, an own `.env`) refuses uploads after the update until
  `FIRSTLINE_STORAGE_KEY` is set for the web app and the notifications server; files stored before
  open throughout, phones keep queued photos and send them later (a 503 is retried), and Server
  Setup and the deploy log say what to set. The update notes in `self-hosting/updating` say both.
- **Done when:** a file uploaded on the local stack is unreadable in the storage console and opens in
  the app; the Go and Node cross-test passes; a server started without the key refuses uploads.

### Phase 3: existing files, and rotation

- [x] Background job for existing files (D8) and for rotation (D6), with progress.
      Built on `feat/storage-p3` (`apps/web/lib/storage/encryption/`). `instrumentation.ts`
      starts it in every web container; a PostgreSQL advisory lock lets one work at a time and
      goes with the connection of a container that stops. It walks `dev/`, `prod/` and `staging/`
      one file at a time. Per file: read the version it saw, write the encrypted copy (a plain
      file sealed with a new data key; a file on the previous key with only its header wrapped by
      the current key) to a pending object under `firstline-system/storage-encryption/pending/`,
      read it back and compare the SHA-256 of the plain bytes, replace the file only if it is
      still that version (`If-Match`), read it back and compare again, then remove the copy.
      Nothing is held whole in memory (64 KiB chunks, streamed). Readers name the object their
      header came from on the range read (`If-Match`) and start again when the job replaced it
      in between. Progress and the admin's pause and "check every file again" are small records
      in the bucket, sealed with the storage key (`firstline-system/storage-encryption/`), so
      every container sees them and no migration is needed; a pass carries on from its last
      file after a restart, and pending copies a stopped run left are removed (or put back when
      the replaced file doesn't open). Reads are paced (`FIRSTLINE_STORAGE_JOB_MB_PER_SECOND`,
      8 MB/s when empty, 0 = no limit). A short pass every six hours takes files written since
      the last one; "check every file again" also opens files on the current key whole, to find
      damaged ones. Damaged files and files on another key are listed and left as they are.
      `FIRSTLINE_STORAGE_KEY_PREVIOUS` (web app only: the notifications server never opens a
      stored file) is accepted by every reader. Server Setup: a "Stored file encryption" card
      (state, progress, files left and why, pause, carry on, check again, when the previous key
      can go) over `GET`/`POST /api/admin/.../storage-encryption` (admin only, blocked on a demo).
- [x] Docs: `self-hosting/updating` (what the job does after the update), rotation steps
      (`self-hosting/running-your-server`), `self-hosting/security-checklist`,
      `services/object-storage`, `leadership/data-and-privacy`.
- **Done when:** on a copy of the test server's storage, the job encrypts every file, survives a
  restart midway, and a rotation leaves zero files on the old key.
  Rehearsed twice on a local stack instead (the brief kept the test server out of reach): 196
  plain files of every kind (0.49 GB, four of 100 to 150 MB) written straight to storage; the
  job encrypted all of them, carried on after the server was killed midway (SIGKILL in run 1,
  SIGTERM in run 2, both during a large file), every file opened whole and by range during and
  after (hash equal to the plain file), a rotation left zero files on the old key, and two files
  damaged in storage were listed while the rest went on. Timings: about 9 minutes per GB at
  8 MB/s, 75 s per GB unpaced; a rotation about 65 s per GB; a check about 47 s per GB.

### Phase 4: backups and the database volume

- [ ] Stored backups are encrypted through Phase 2 already; this phase adds the backups page line,
      the setup wizard note, and the docs section on disk encryption for the database volume
      (docs guidance only, Q14).
- **Done when:** the docs say where each copy of the data is encrypted and by which key, checked
  against this plan's table.

### Phase 5: field encryption for server-only secrets

- [ ] Inventory (a table in this plan: column, synced or not, searched or not, decision), then the
      columns chosen, with a migration that rewrites them once.
- **Done when:** the inventory is in the plan and the chosen columns are unreadable in a database
  dump and work in the app.

### Phase 6: phone files (app release)

- [ ] Per-device file key, encrypted queue files, out of device backups, deleted after upload.
- [ ] Docs: `clinicians/mobile-app/index`, `leadership/data-and-privacy` (On staff phones).
- **Done when:** on a simulator and the Android phone, a photo queued offline is unreadable in the
  app's files and uploads once online.

### Phase 7: field list and the record key (server, dark)

Needs Phase 2 (the server's key). Independent of Phases 3 to 6.

- [ ] Re-check every row of the [Field list](#field-list-q21) against `main` (search, sorting,
      filters, sync rules, raw SQL) and record changes in this plan.
- [ ] The record key table and migration (server-only: in no sync rule; listed for backups and the
      demo reset), the key made on first use and wrapped by `FIRSTLINE_STORAGE_KEY` (D14), the
      value format (D15) with tests that compute their values at run time.
- [ ] Docs: `developers/security-model` (what is encrypted with which key).
- **Done when:** a value written and read back by the format's tests round-trips; a value moved to
  another row fails; the new table is in no sync rule; nothing else changes on a seeded database.

### Phase 8: the server reads and writes envelopes (dark)

- [ ] The Drizzle column type on every D13 column; the switch (D20), off and not yet offered.
- [ ] One test per server reader with the switch forced on in a scratch database: printable chart
      (`apps/web/lib/export/chartPdf.ts`), OpenEMR send and import (`apps/web/lib/fhir/send/notes.ts`,
      `lib/fhir/import/`, `lib/fhir/export/`), Telegram's save-message route, translation
      (`apps/web/app/api/translate/route.ts`), message notices
      (`apps/web/lib/notifications/patientMessageNotices.ts`), backups and restore
      (`apps/web/lib/backup/`), demo seeding. The patient portal's routes get the same test when
      they land.
- [ ] The guard test (D16) with its allow-list.
- **Done when:** with the switch forced on, every reader test passes and the D13 columns hold only
  envelopes in a database dump; with it off, a seeded database is byte for byte the same as
  before.

### Phase 9: phones read envelopes (app release)

- [ ] Spike first: can op-sqlite register a decrypt function (raw tables), or do local-only tables
      win (D18)? Write the answer here.
- [ ] Key delivery route and its use on the phone (D17); keys deleted and decrypted tables cleared
      at session end, online or offline.
- [ ] The watcher and the local-only tables; message search (F11) and the screens that show D13
      fields read them; plain values pass through (D15).
- [ ] The phone states the new data shape (versions plan D3; [Release order](#release-order-q21)).
- [ ] Docs: `clinicians/mobile-app/index` (sign-out), `leadership/data-and-privacy` (On staff phones).
- **Done when:** on a simulator and the Android phone against a local server with the switch forced
  on, notes, messages and lists show the text, message search finds it, sign-out removes the keys
  and the decrypted tables, and the same build still works against a server with the switch off.

### Phase 10: the switch, and existing rows (server release after Phase 9's)

- [ ] The server's oldest phone shape moves to the one Phase 9 states; the switch is offered (D20).
- [ ] A resumable job encrypts existing rows in batches, outside clinic hours, with progress in
      Server Setup, then runs the sync service's compaction. Every phone downloads those tables
      once again; the upgrade notes say so (versions plan).
- [ ] Docs: `self-hosting/updating` (the job, the one-time download, what stays in old backups and
      the write-ahead log), `self-hosting/security-checklist`.
- **Done when:** on a copy of real-shaped data, the job encrypts every D13 value, survives a restart
  midway, leaves no plain D13 value in a dump, and a phone from Phase 9 shows everything after its
  download.

### Phase 11: rotation, people leaving, backups

- [ ] Rotation (D21): new key, batched re-encryption, both keys on phones meanwhile, the old key
      retired at zero values; a command and a Server Setup button with a confirm step.
- [ ] Downloaded backups carry the record keys inside the passphrase encryption; restore checks the
      key before it writes anything.
- [ ] Docs: `self-hosting/backups` (what a restore needs), the rotation steps, and when to rotate
      (a leak, an unreachable lost phone), not after every departure.
- **Done when:** a rotation on the test server leaves zero values on the old key while phones keep
  showing text; a downloaded backup restores on a second server with only its passphrase; a stored
  backup restores only with the server's key.

## Coordinating with

- **Uploads and files fix** (`fix/uploads-and-files`, draft pull request 49): it changes how stored
  files are answered (one helper sets the type, nosniff and a content policy). Phase 1 builds on it
  once merged; rebase on `main` first.
- **Versions plan**: Phase 2 adds a new required setting on servers that encrypt; the release notes
  must say so, and the deploy must not fail on servers that have not set it yet (D11 refuses
  uploads, it does not stop the app). Phases 9 and 10 are a data shape change in its terms and wait
  for its Phase 1 (the window); [Release order](#release-order-q21).
- **Sessions plan**: D17 deletes the record keys when a session ends, so Phase 9 builds on its phone
  phase (session end on the phone, "remove patient data"); the app version per session shows which
  builds can't read envelopes yet (D20).

## Decisions

Kyle answered Q11, Q12, Q14 and Q15 on the "security-plans" board on 24 Dec 2026 (P11 to P15 in
earlier drafts), each with the recommended choice. Q13 led to more research and was replaced by
Q21, which he answered the same day with the recommended choice.

| # | Question | Decided (Kyle, 24 Dec) |
| --- | --- | --- |
| Q11 | Where the server's key lives by default | A setting made by the installer, with a printable copy to keep offline; key file and outside key service as options (D5) |
| Q12 | Encrypt files stored before the update? | Yes, with a background job (D8) |
| Q13 | Encrypt patient names and notes in the database too? | Replaced by Q21 after research. Kyle: "can we do some more research with the power sync docs to see how they work with encrypted databases? I struggle to believe power sync doesn't support that?" |
| Q14 | Disk encryption for the database | Docs guidance only (Phase 4) |
| Q15 | Encrypt files waiting to upload on the phone? | Yes, with the phone's own key (D10) |
| Q21 | Encrypt notes and messages inside the database? | "Yes: notes, messages and transcripts, with a key the server and signed-in phones hold" (option b of the research; D13 to D21, Phases 7 to 11) |

### Q21: PowerSync and encrypted data (decided)

The research is in [`database-fields-research.md`](database-fields-research.md). In short:
PowerSync supports an encrypted phone database (Firstline already uses it) and syncing fields the
app encrypted itself, which phones decrypt into local tables, so offline charts and search keep
working. The cost sits in the server features that read notes and messages, which keep working
because the server holds the key too. Kyle chose that option (b). It is Phases 7 to 11 here, in the
order the versions plan's window allows.

## Rules for agents working on this

- One phase per branch off `origin/main`. Phases 2, 3, 5, 7, 10 and 11 change stored data: Kyle
  approves before `main`, after an upgrade rehearsal on a copy of real-shaped data. Phase 9 is an
  app release; Phase 10 ships only after it (Release order).
- Use the platform's crypto libraries only (Node `crypto`, Go `crypto/aes` and `crypto/cipher`,
  the phone's existing `react-native-quick-crypto`); no hand-written primitives.
- No keys, nonces or test vectors as long literals in the repo; compute them in tests.
- Secrets stay in env; Server Setup shows fingerprints only.
- Docs pages travel with the phase. Add new edge cases to the table in the same pull request.

## Tracking

| Phase | Status |
| --- | --- |
| 0 One door to storage | On `main` (pull request 86) |
| 1 Reads through the app | On `main` (pull request 88) |
| 2 New files encrypted | Built on `feat/storage-p2`; waits for Kyle's approval after the upgrade rehearsal |
| 3 Existing files, rotation | Not started |
| 4 Backups, database volume | Not started |
| 5 Field encryption | Not started |
| 6 Phone files | Not started |
| 7 Field list, record key | Not started (after Phase 2) |
| 8 Server reads and writes envelopes | Not started |
| 9 Phones read envelopes | Not started (spike first; after versions Phase 1 and the sessions phone phase) |
| 10 Switch, existing rows | Not started (a release after Phase 9) |
| 11 Rotation, leavers, backups | Not started |

Next task: Phase 1.

## Sources

- HIPAA Security Rule, 45 CFR 164.312(a)(2)(iv): https://www.law.cornell.edu/cfr/text/45/164.312
- HHS, guidance to render unsecured PHI unusable (data at rest: consistent with NIST SP 800-111):
  https://www.hhs.gov/hipaa/for-professionals/breach-notification/guidance/index.html
- NIST SP 800-38D (GCM), §8.3 on the number of invocations with random nonces:
  https://nvlpubs.nist.gov/nistpubs/Legacy/SP/nistspecialpublication800-38d.pdf
- NIST SP 800-57 Part 1 Rev. 5 (key management):
  https://csrc.nist.gov/pubs/sp/800/57/pt1/r5/final
- OWASP Cryptographic Storage Cheat Sheet (DEK and KEK, key rotation, where to encrypt):
  https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html
- AWS KMS cryptography details, "Envelope encryption":
  https://docs.aws.amazon.com/kms/latest/developerguide/kms-cryptography.html
- PostgreSQL, "Encryption Options" (no built-in data file encryption; file-system or block
  encryption; pgcrypto): https://www.postgresql.org/docs/current/encryption-options.html
- PowerSync, "Data Encryption" (TLS, the phone database at rest, end-to-end with raw tables and the
  E2EE example app): https://docs.powersync.com/client-sdks/advanced/data-encryption
- PowerSync, "Raw SQLite Tables" (sync statements with column parameters; migrations are the
  developer's job): https://docs.powersync.com/client-sdks/advanced/raw-tables
- PowerSync, "Local-Only Usage" (`localOnly: true` tables are not uploaded):
  https://docs.powersync.com/client-sdks/advanced/local-only-usage
- PowerSync, "Compacting Buckets" (self-hosted: the `compact` command):
  https://docs.powersync.com/maintenance-ops/compacting-buckets
- PowerSync community, E2EE chat example README (`chatMirrors.ts` decrypts into plaintext mirror
  tables; what stays plain): https://github.com/powersync-community/react-supabase-chat-e2ee/blob/main/packages/e2ee-chat/README.md
- The rest of the PowerSync sources are in the research file.
- OWASP ASVS 5.0.0 V11 (cryptography), V13.3 (secrets), V14 (data protection):
  https://github.com/OWASP/ASVS/tree/v5.0.0
- Apple Platform Security, Data Protection classes:
  https://support.apple.com/guide/security/data-protection-classes-secb010e978a/web
- Android, encryption (file-based encryption; full-disk encryption not allowed on new devices with
  Android 10 and higher): https://source.android.com/docs/security/features/encryption
