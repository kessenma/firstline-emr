# Built-in encryption of stored data: plan

Status: plan only, nothing built. Branch: `docs/security-plans`. Kyle answered its questions on
24 Dec 2026 (Decisions, below); Q13 stays open.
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
| Patients, notes, messages, every other table | PostgreSQL volume | No: left to the server's disks |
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
| The database volume alone | Everything in it | Everything except the short list of field-encrypted columns (D9) |
| A whole copy of the server's disk, with Coolify's settings | Everything | Everything: the key is in Coolify's settings on the same disk. Only a key kept elsewhere (D5 options) changes this |
| Control of the running server, or an admin's account | Everything | Everything. The app must decrypt to work. Encryption at rest does not help here; access rules, two-step sign-in, sessions and audit records do |
| A lost or stolen phone | The encrypted database while locked; queued files under the phone's protection | Same, and queued files are also encrypted with the phone's key (D10) |

Honest summary for the docs: "Files and backups are encrypted with a key your server holds. This
protects copies of the storage and backups. It does not protect against someone who controls the
running server."

## Options looked at

| Option | Covers | Cost | Verdict |
| --- | --- | --- | --- |
| Encryption by the storage service (S3 server-side encryption) | That provider's disks | Depends on the provider; the provider decrypts for anyone holding the access keys; not available the same way on every S3 service. RustFS's support not verified | No: does not protect a leaked access key or a copied bucket |
| Encryption in Firstline before upload (envelope encryption) | Any S3 service, copies, the console, leaked access keys, backups in storage | Files must be read through the app (D3); a key to keep | **Yes**, the main piece |
| Transparent encryption inside PostgreSQL | The database files | Community PostgreSQL has none; its docs point to file-system or block encryption and `pgcrypto` | Not available |
| Field encryption of columns | Chosen columns, even in a database copy and the sync service's storage | Synced columns reach phones as ciphertext, so phones need the key and decrypt locally (PowerSync's documented pattern); no server search or sorting on them; the server holds the key | Server-only secrets now (D9); free-text clinical fields waiting for Q13 ([research](database-fields-research.md)) |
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

## Non-goals

- End-to-end encryption where the server never holds the key. Sync and phone charts would not
  need the server to read fields, but the web app, PDFs, OpenEMR, Telegram, translation and notices
  do ([research](database-fields-research.md), option c).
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
- **D9. Field encryption only for server-only secrets.** Phase 5 starts with an inventory of
  columns that hold secrets or contact details, never sync to phones and are never searched or
  sorted on, and encrypts those with the same envelope (one data key per column family, wrapped by
  the server's key). Today's authenticator and OpenEMR encryption stay as they are. Whether notes,
  messages and transcripts get the same treatment, with a key signed-in phones also hold, is Q13
  (open; see [the research](database-fields-research.md)). Until Kyle decides, disk encryption
  covers them. Names stay plain either way: server search finds part of a name, which an
  encrypted or hashed name can't do.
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

## File format (draft for the spike)

```
magic "FLE1" | version 1 | key id (8 bytes) | wrapped data key (12-byte nonce, 32-byte key, 16-byte tag)
| nonce prefix (7 bytes) | chunk 0 | chunk 1 | ... | last chunk
chunk = AES-256-GCM(data key, nonce = prefix || chunk number (4 bytes) || last flag (1 byte),
                    associated data = object path, 64 KiB of the file) + 16-byte tag
```

Phase 2 starts with a spike that writes and reads this in Node and Go, measures the speed of a
100 MB file through the streaming route on the test server, and checks range reads in Safari's
audio player. The numbers go into this plan before the build.

## Flows

```
upload:  route -> storageService.upload -> new data key -> encrypt in chunks -> PUT object (header + chunks)
read:    client -> get-signed-url -> app-signed link -> streaming route -> GET object
         -> plain? pass through : unwrap data key with the key named in the header -> decrypt chunks
            (only the chunks a Range asks for) -> answer with the stored type
rotate:  set new key, old to _PREVIOUS -> job rewrites headers -> "0 files on the old key" -> remove old
migrate: job lists objects -> header present? skip : encrypt and replace -> progress in Server Setup
```

## Admin and IT experience

- **Server Setup → Encryption**: key fingerprint, where the key comes from (setting, file, outside
  service), files encrypted / not yet / on the previous key, the background job's progress, and the
  "keep a copy of the key offline" step. Nothing here shows or edits the key (secrets stay in env).
- **Admin dashboard → Database Backups**: a line saying stored backups are encrypted with the
  server's key, and that the downloaded copy needs its own passphrase to be restorable elsewhere.
- **Docs**: the table "What this protects, and what it does not", the key card, rotation steps, and
  disk encryption guidance for the database volume.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Key not set on a server with encrypted files | Uploads refused with a clear message; plain files still served (D11) | 2 |
| Key set but wrong | Same, with "the key does not open these files" | 2 |
| Notifications server has no key | It refuses to store Telegram media and says so in its health answer; the web app shows it in Server Setup | 2 |
| Restore on a new server | Needs the key too; the backups page and the setup wizard say so; a downloaded backup with a passphrase does not need it | 4 |
| Patient deleted | Deleting by prefix is unchanged; with per-file keys, a file copied elsewhere before deletion is still unreadable without the server key | 2 |
| Telegram sending a photo by link | Telegram fetches the app-signed link; the server must be reachable from the internet, as storage links needed to be. Where it is not, send the bytes instead of a link | 1 |
| Thumbnails | Made from the decrypted original and stored encrypted like any file | 2 |
| Browser PDF viewer and audio seeking | Range requests answered by decrypting only the needed chunks; checked in Safari, Chrome and Firefox | 1, 2 |
| Background job interrupted | Resumable; a half-written replacement is never visible because the upload replaces the object only when complete | 3 |
| Very large files | Streamed chunk by chunk, never held whole in memory | 2 |
| Demo server | Uses the same code with its own key; demo media is not stored anyway | 2 |
| Phone queued file after the key is lost (app reinstalled) | The file cannot be read; the queue reports it as lost, as for any queued file whose database was reset | 6 |
| External S3 service with its own versioning | Older plain versions stay in the provider's history; docs say to expire old versions after the job | 3 |

## Phases

Smallest useful first: nothing is encrypted until Phase 2, but Phases 0 and 1 make it a one-line
switch.

### Phase 0: one door to storage (no behaviour change)

- [ ] Move `apps/web/lib/fhir/import/store.ts` onto `storageService`. A guard test fails when a file
      outside `lib/storage/` sends `PutObjectCommand` or `GetObjectCommand`.
- **Done when:** the guard passes with an allow-list of zero; existing storage tests pass.

### Phase 1: files are read through the app

- [ ] Streaming route with app-signed tickets and `Range`; `get-signed-url` returns those links;
      profile pictures signed in the session use them too.
- [ ] Docs: `services/object-storage`, `developers/security-model`.
- **Done when:** on a local stack, every kind of stored file opens in the web, in a released phone
  build and in Telegram; seeking works in audio and video; the storage service's own address is no
  longer handed to clients.

### Phase 2: new files are encrypted

- [ ] The spike above, then the format in `apps/web/lib/storage/` and in the notifications server;
      `FIRSTLINE_STORAGE_KEY` (and `_FILE`); the installer makes the key; Server Setup section; the
      refuse-without-key rule.
- [ ] Docs: `self-hosting/security-checklist` (new key row), `self-hosting/running-your-server`,
      `leadership/data-and-privacy` (where data is kept), `self-hosting/backups`.
- **Done when:** a file uploaded on the local stack is unreadable in the storage console and opens in
  the app; the Go and Node cross-test passes; a server started without the key refuses uploads.

### Phase 3: existing files, and rotation

- [ ] Background job for existing files (D8) and for rotation (D6), with progress.
- [ ] Docs: `self-hosting/updating` (what the job does after the update), rotation steps.
- **Done when:** on a copy of the test server's storage, the job encrypts every file, survives a
  restart midway, and a rotation leaves zero files on the old key.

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

## Coordinating with

- **Uploads and files fix** (`fix/uploads-and-files`, draft pull request 49): it changes how stored
  files are answered (one helper sets the type, nosniff and a content policy). Phase 1 builds on it
  once merged; rebase on `main` first.
- **Versions plan**: Phase 2 adds a new required setting on servers that encrypt; the release notes
  must say so, and the deploy must not fail on servers that have not set it yet (D11 refuses
  uploads, it does not stop the app).
- **Sessions plan**: nothing shared.

## Decisions

Kyle answered Q11, Q12, Q14 and Q15 on the "security-plans" board on 24 Dec 2026 (P11 to P15 in
earlier drafts), each with the recommended choice. Q13 is open.

| # | Question | Decided (Kyle, 24 Dec) |
| --- | --- | --- |
| Q11 | Where the server's key lives by default | A setting made by the installer, with a printable copy to keep offline; key file and outside key service as options (D5) |
| Q12 | Encrypt files stored before the update? | Yes, with a background job (D8) |
| Q13 | Encrypt patient names and notes in the database too? | **Open.** Kyle: "can we do some more research with the power sync docs to see how they work with encrypted databases? I struggle to believe power sync doesn't support that?" See below; D9 and Phase 5 stand until he decides |
| Q14 | Disk encryption for the database | Docs guidance only (Phase 4) |
| Q15 | Encrypt files waiting to upload on the phone? | Yes, with the phone's own key (D10) |

### Q13: PowerSync and encrypted data

The research is in [`database-fields-research.md`](database-fields-research.md). In short:
PowerSync supports an encrypted phone database (Firstline already uses it) and syncing fields the
app encrypted itself, which phones decrypt into local tables, so offline charts and search keep
working. The cost sits in the server features that read notes and messages. It recommends
encrypting free-text clinical fields with an organization key the server and signed-in phones
hold, as a phase after Phase 3, and proposes a board question (Q21) to replace Q13. If Kyle picks
it, it becomes Phase 7 here, ordered with the versions plan's compatibility window.

## Rules for agents working on this

- One phase per branch off `origin/main`. Phases 2, 3 and 5 change stored data: Kyle approves
  before `main`, after an upgrade rehearsal on a copy of real-shaped data.
- Use the platform's crypto libraries only (Node `crypto`, Go `crypto/aes` and `crypto/cipher`,
  the phone's existing `react-native-quick-crypto`); no hand-written primitives.
- No keys, nonces or test vectors as long literals in the repo; compute them in tests.
- Secrets stay in env; Server Setup shows fingerprints only.
- Docs pages travel with the phase. Add new edge cases to the table in the same pull request.

## Tracking

| Phase | Status |
| --- | --- |
| 0 One door to storage | Not started |
| 1 Reads through the app | Not started |
| 2 New files encrypted | Not started (spike first) |
| 3 Existing files, rotation | Not started |
| 4 Backups, database volume | Not started |
| 5 Field encryption | Not started |
| 6 Phone files | Not started |

Next task: Phase 0.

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
- PowerSync, "Data Encryption" (TLS, the phone database at rest, end-to-end by syncing
  ciphertext); the rest of the PowerSync sources are in the research file:
  https://docs.powersync.com/client-sdks/advanced/data-encryption
- OWASP ASVS 5.0.0 V11 (cryptography), V13.3 (secrets), V14 (data protection):
  https://github.com/OWASP/ASVS/tree/v5.0.0
- Apple Platform Security, Data Protection classes:
  https://support.apple.com/guide/security/data-protection-classes-secb010e978a/web
- Android, encryption (file-based encryption; full-disk encryption not allowed on new devices with
  Android 10 and higher): https://source.android.com/docs/security/features/encryption
