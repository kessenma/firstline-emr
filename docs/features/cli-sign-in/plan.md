# Command-line sign-in with a code and a link: plan

Status: plan only, nothing built. Branch: `docs/security-plans`. Kyle answered its questions on
24 Dec 2026 (Decisions, below); his answer on Q8 changed how account tools work (D6).
Code facts were read on `main` at `55398347` (23 Dec 2026). Standards facts were checked on
23 Dec 2026; sources are at the end.

## Goal

An admin signs the `firstline` command in from a terminal the way Kyle described on compliance Q39:
"the CLI print a code + giving them a link to enter the code in. then when they click the link it
makes sure they are logged in and have an admin account". Once signed in that way, the CLI runs
commands, account tools included, without a new approval per run. Kyle on Q8: "I meant the 2fa
sign in to let admins sign in and use the cli. Once they are signed in I didn't mean to make them
do 2fa for every action in the cli." The operator's command stays the very last resort, and
becomes something an operator can actually run on a production server.

## Why this is needed

- The `firstline` command exists (`apps/cli`, docs under `command-line/`). Today an admin makes a
  key in the web (**Data Exchange → Command-line keys → New key**), gets a one-time pairing code and
  types it into the terminal (`firstline login <server>`). Kyle's idea is the other direction:
  the terminal starts, the browser approves. That is the OAuth 2.0 device authorization grant
  (RFC 8628), the flow GitHub documents for CLI tools and the Azure CLI uses when it cannot open a
  browser.
- Account tools (resetting someone's two-step sign-in, ending sessions) exist only in the web
  admin dashboard, plus one operator script, `pnpm 2fa:reset <email>`
  (`apps/web/scripts/reset-two-factor.ts`), for the case where nobody in the app may reset.
- That script runs from a repository checkout with `DATABASE_URL`; the production web image does
  not contain `apps/web/scripts/` (its runner stage copies only Next's standalone output, the CLI
  bundle and the `firstline` wrapper; see `apps/web/Dockerfile`). On a quick install the last
  resort needs a checkout and a way to reach the database.

## Outcome we want

- `firstline login <server>` prints a short code and a link. An admin who is signed in on the web
  (with two-step sign-in, as always) opens the link, checks the code matches, chooses what the key
  may do and approves. The terminal finishes by itself.
- The machine still makes its own key pair and keeps the private key; everything after pairing
  works as today (5-minute tokens, scopes, revoking, last use). A key paired from the terminal ends
  with its session; a key paired with a code keeps its expiry in days.
- A command line signed in this way is a session like a browser's: same lifetime and idle limits,
  listed under Where you're signed in, ended from there. While it is open it can run a small set of
  account commands (two-step reset, ending sessions) without asking again, under the
  organization's reset rule.
- `firstline-operator` inside the server image for the last resort, run with `docker exec`.
- Every step is written to the data exchange log and shown in the web.

## Non-goals

- Replacing the operator's last resort. When the only admin is locked out, nobody can approve in
  the browser, so a browser approval cannot stand in for it (Kyle on Q39: "fine to have it as a
  very last resort in a command").
- Device sign-in for anyone but admins. Clinicians have no CLI.
- Adding the device grant to the web app's own OpenID provider (`apps/web/lib/oidc-provider.ts`),
  which serves the admin consoles behind Zitadel. The CLI already has its own key-bound tokens,
  scopes and revoking; a second token system would be two things to keep safe.
- New scopes for routine work. Export, import, OpenEMR and API clients stay as they are.

## Findings that shape the plan

| # | Finding | Where | Consequence |
| --- | --- | --- | --- |
| F1 | Pairing today: admin-made code (4-character handle plus a 10-character secret, Crockford base 32, 50-bit secret), works once for 10 minutes, five wrong secrets kill it | `packages/shared/src/cli/scopes.ts` (`PAIR_CODE`), `apps/web/lib/cli/keys/store.ts` | Device sign-in adds a second way to reach the same "key paired" state; it does not replace the key model |
| F2 | After pairing, the CLI signs a short assertion with its private key and trades it for a 5-minute `flc_` token; only the token's hash is stored; every request re-reads token, key and admin | `apps/cli/src/auth.ts`, `store.ts` header | The device flow ends by registering the machine's public key; the CLI then uses its normal token path |
| F3 | Keys are made in one place for admins (`app/api/admin/data-exchange/cli-keys/route.ts`) and paired at `app/api/cli/pair/route.ts` | as named | Phase 0 makes one function that creates an active key for an admin and a public key, used by both paths |
| F4 | The CLI is built into the web image (`/usr/local/bin/firstline`, keys in the `/var/lib/firstline-cli` volume) and offered at `/cli/firstline.mjs`; a contract number is checked before pairing and before each command | `apps/cli/container/firstline`, `packages/shared/src/cli/contract.ts` | Device sign-in raises the contract's minor number only: old CLIs keep pairing with a code |
| F5 | The organization's two-step reset rule (any admin, two admins, off) is enforced in the web routes | `docs/features/two-factor-recovery-plan.md` D12, `apps/web/lib/twoFactorResetPolicy.ts` | A CLI account command calls the same server functions, so the rule applies unchanged |
| F6 | The operator script is not in the production image (Why, above) | `apps/web/Dockerfile` | Phase 2 ships it as a bundled command in the image |
| F7 | CLI events go to `data_exchange_log`; failed pairing attempts are counted in one row per hour, not one row per try | `apps/web/db/schema/dataExchange.ts`, `store.ts` | New events use the same table and the same "count, don't flood" rule |

## Architecture decisions

- **D1. Device sign-in follows RFC 8628, ending in a paired key.** The CLI makes its key pair first
  and sends the public key with the request. The server answers with `device_code`, `user_code`,
  `verification_uri`, `verification_uri_complete`, `expires_in` and `interval` (RFC 8628 §3.2).
  The CLI polls the token endpoint with the device code grant and gets `authorization_pending`,
  `slow_down`, `access_denied` or `expired_token` until an admin decides (§3.5). On approval it
  receives the pairing result (key id, admin, scopes, expiry) and a first 5-minute token.
- **D2. The device code is bound to the machine's key.** Each poll carries an assertion signed with
  the private key whose public half came with the request. A device code copied off the screen or
  from a log is worthless without that key. This goes beyond RFC 8628, which treats the CLI as a
  public client (§5.6).
- **D3. The user code is short and the guessing is bounded.** Eight letters from RFC 8628's
  base-20 set ("BCDFGHJKLMNPQRSTVWXZ", shown as `WDJB-MJHT`), about 34.5 bits. It lives 10 minutes,
  and each signed-in admin may enter five wrong codes in 10 minutes. RFC 8628 §5.1 works through
  this case: with five tries allowed, the chance of a lucky guess is about one in four billion.
  The device code is 256 random bits, stored as a hash.
- **D4. The approval page fights phishing.** RFC 8628 §5.4 warns that an attacker can start the
  flow and send someone the code. The page says "A terminal is asking to act as you", shows the
  machine name the CLI sent, its CLI version, the address the request came from and how long ago,
  and asks "Is this code on your screen right now?" before **Approve**. The link that already holds
  the code (`verification_uri_complete`) still shows the code to compare. API clients are never
  ticked for the admin, as in **New key** today.
- **D5. Only a recently signed-in admin can approve.** The page needs a web session of an admin
  account. If that sign-in is older than 15 minutes (decided, Q9), it asks for the password or
  second step again (ASVS V7.5.3). This is the two-step check Kyle meant on Q8: it happens once,
  at sign-in.
- **D6. A browser sign-in makes a CLI session; account tools run inside it (decided, Q8).**
  - A device sign-in (D1 to D5) makes a session row of kind `cli` in the sessions plan's
    `staff_sessions` table, tied to the paired key. The CLI gets its 5-minute tokens only while
    that row is open.
  - The session has the browser's limits from the sessions plan (absolute lifetime, 12 hours to
    start, and idle limit, 30 minutes to start, with the same organization settings). Idle means no
    command was run. When it ends, `firstline` says so and asks to sign in again.
  - It is listed under Where you're signed in ("Command line on <machine>") and ends from there,
    by the admin or by any admin, like any session. Losing admin rights ends it.
  - While it is open, `firstline accounts reset-two-factor <email>` and, once the sessions plan's
    Phase 1 is in, `firstline accounts end-sessions <email>` run at once, with no new code or
    browser step. The server does exactly what the web admin section does, through the same
    functions, including the organization's reset rule (F5): under "Two admins" the CLI makes the
    request and a second admin still approves it in the web; under "Off" it is refused.
  - Every command is written to the data exchange log with the session, and a reset is also
    written to the person's record, as the web does today.
  - Keys paired with an admin-made code (D9) get no account tools and no session: they are for
    scripts and keep their scopes and expiry. Only a browser sign-in with the admin's two-step
    check can reach account tools.
  - Trade-off, said plainly: someone who copies a signed-in machine's key file can use account
    tools until the session ends. The limits above, ending it from the list, the log and the
    notice the person gets after a reset are what bound that. Approving every run was the
    stricter choice; Kyle chose not to (Q8).
- **D7. The operator's last resort ships in the image.** `firstline-operator reset-two-factor
  <email>` runs inside the web container (`docker exec -it <web container> firstline-operator
  ...`), reads the container's own database setting, asks for the email again, and does what the
  script does today (works under any setting, closes open requests, signs the person out
  everywhere, prints one temporary code). It also tells every admin in the app and the staff bot
  that the operator command was used. It has no network side: shell access to the host is the
  proof (decided, Q10).
- **D8. Keys made either way are the same keys.** The keys list shows "Paired from the terminal"
  or "Paired with a code", plus who approved. Revoke, expiry notices and "stops when the admin
  loses admin rights" are unchanged. The one difference: a key paired from the terminal ends with
  its session (D6) instead of after a number of days.
- **D9. Admin-made codes stay.** A machine with no browser nearby, or a script, keeps the pairing
  code path (decided, Q7: keep both; code-and-link is the default).

## Data model

`cli_approvals` (new, server only), one row per device sign-in:

| Column | Type | Note |
| --- | --- | --- |
| `id` | uuid, primary key | |
| `device_code_hash` | varchar(64) | SHA-256 of the device code |
| `user_code` | varchar(8) | Unique among open rows; matched case-blind without dashes |
| `public_jwk`, `jwk_thumbprint` | jsonb, varchar(64) | The key the polls must sign with (D2) |
| `machine_name`, `cli_version`, `request_ip` | varchar | Shown on the page (D4) |
| `status` | varchar(12) | `pending`, `approved`, `denied`, `expired`, `used` |
| `decided_by`, `decided_at` | uuid, timestamptz, null | |
| `scopes` | text[], null | Chosen on approval |
| `key_id` | uuid, null | The key made on approval |
| `session_id` | uuid, null | The `cli` session made on approval (Phase 3; references `staff_sessions`) |
| `created_at`, `expires_at`, `last_polled_at` | timestamptz | `expires_at` is 10 minutes after creation |

Wrong user codes are counted per admin in the database (not in process memory), so the limit holds
across restarts and several web processes. A daily sweep deletes rows a day after they expire.

Side lists: not synced (no sync rule; published by the `FOR ALL TABLES` publication, so it has a
primary key); left out of backups; added to `WIPE_TABLES` in `apps/web/lib/demo/resetPlan.ts`;
the demo policy refuses the new routes on a demo server (`apps/web/lib/demo/policy.ts`), as it does
for CLI keys.

## Flows

Device sign-in:

```
terminal                                   server                         admin's browser
firstline login https://org.example
  make key pair
  POST /api/cli/device {publicJwk, machineName, cliVersion}
                                           -> device_code, user_code WDJB-MJHT,
                                              verification_uri /cli/approve, interval 5, expires_in 600
  prints: Open https://org.example/cli/approve and enter WDJB-MJHT
  polls POST /api/cli/token (device code grant + signed assertion), every 5 s
                                           <- authorization_pending
                                                                          signs in (two-step as usual)
                                                                          enters code, sees machine,
                                                                          version, address; ticks Export
                                                                          and Account tools; Approve
                                           key and cli session made for that admin
                                           <- paired: key id, scopes, session limits, first token
  "Signed in to https://org.example as Amira Haddad (export, account tools) until 21:40."
```

A CLI account command, inside an open CLI session:

```
firstline accounts reset-two-factor person@org.example
  -> POST /api/cli/accounts/reset-two-factor (normal 5-minute token; server checks the cli session
     is open, the key has Account tools, the admin is still an admin)
  -> server runs the same reset as the web, under the organization's rule; session's last activity
     moves; data exchange log and the person's record written
  <- the temporary code (any admin rule), "request made, waiting for a second admin" (two admins)
     or the web's refusal (off)
```

Errors the CLI explains in one line each: code expired (start again), denied, slow down (it waits
longer), server too old for device sign-in (use a code from Data Exchange instead), session ended
(sign in again), account tools need a browser sign-in (a code-paired key).

## Admin and user experience

- **`/cli/approve`** (web, admins): a code box, or the code already filled from the link; then the
  request card (machine, version, address, age), "Is this code on your screen right now?", the
  scopes from **New key** plus **Account tools** (offered only here, never ticked for the admin),
  a line saying the session ends after 12 hours or 30 minutes without a command (the
  organization's numbers), **Approve** and **Deny**.
- **Data Exchange → Command-line keys**: pending requests at the top with **Deny**; each key says how
  it was paired and who approved; a browser-signed-in key shows its session and "ends with the
  session".
- **Profile → Where you're signed in** and the admin's per-person list (sessions plan): "Command
  line on <machine>" lines, ended like any other.
- **Data Exchange → log**: requested, approved, denied, expired, paired; each account command with
  its session and target; operator command used.
- Deliberately not possible: approving from the phone app (the page is web-only); account tools on
  a code-paired key; ticking API clients or Account tools by default.

## Edge cases

| Case | Handling | Phase |
| --- | --- | --- |
| Admin opens the link while signed out | Sign-in, two-step included, then back to the page with the code | 1 |
| Signed in, but not an admin | "Only admins can approve a terminal." Nothing is recorded against the code | 1 |
| Signed in more than 15 minutes ago | Asked to confirm with password or second step (D5) | 1 |
| Code typed wrong five times | That admin waits 10 minutes; the code itself keeps working for its owner | 1 |
| Phishing: someone sends an admin a code | Page shows machine, address and age and asks whether the code is on their screen (D4); approval only grants what the admin ticks | 1 |
| Two terminals, two codes | Independent rows | 1 |
| CLI killed while waiting | The row expires after 10 minutes | 1 |
| Poll with the right device code but another key | Refused (D2) and counted | 1 |
| Polling too fast | `slow_down`; the CLI adds 5 seconds as RFC 8628 §3.5 says | 1 |
| Older CLI against a newer server | Pairs with a code as today (F4) | 1 |
| Newer CLI against an older server | `GET /api/cli/info` shows no device sign-in; the CLI asks for a pairing code | 1 |
| Inside the web container (`docker exec ... firstline login`) | Same flow; the link names the server's public address | 1 |
| Demo server | Device sign-in refused like key making | 1 |
| Account command under the "Off" reset rule | Refused with the web's message; the operator command is named as the last resort | 3 |
| Account command under "Two admins" | Becomes a request; a second admin approves in the web; the CLI says so | 3 |
| Account command from a code-paired key | Refused: "account tools need a browser sign-in" | 3 |
| CLI session reaches its idle or total limit mid-script | The next command gets the session's end reason; nothing half done (each command is one server call) | 3 |
| CLI session ended from the sessions list | The next token request is refused; the CLI says it was ended | 3 |
| Copied key file of a signed-in machine | Works only until the session ends (limits, list, losing admin rights); every command is logged (D6 trade-off) | 3 |
| Admin loses admin rights while a request waits | Approval refused; existing keys stop as today | 1 |
| Operator command run by mistake | Asks for the email a second time; every admin is told it ran | 2 |

## Phases

### Phase 0: one way to create a paired key (no behaviour change)

- [ ] Move key creation into one function in `apps/web/lib/cli/keys/store.ts` that both the admin
      route and the pairing route call. Existing CLI tests (`pnpm --filter @firstline/cli test`,
      `keys.db.test.ts`) pass unchanged.
- **Done when:** the keys a code pairing makes are byte-for-byte the same rows as before on a
  scratch database (ids and timestamps aside).

### Phase 1: device sign-in

- [ ] `cli_approvals` table (Drizzle migration in `_journal.json`), `POST /api/cli/device`, the
      device code grant on `POST /api/cli/token`, `/cli/approve` page, the keys list and log lines,
      the sweep, demo policy rules, routes listed in `apps/web/lib/routeCallers.allow.ts` or given
      caller checks.
- [ ] CLI: `firstline login <server>` uses the link and code when the server offers it;
      `firstline login <server> --code` keeps the pairing code. `CLI_CONTRACT` minor bump.
- [ ] Until Phase 3, a key paired from the terminal expires 12 hours after approval and has no
      account tools.
- [ ] Docs: `command-line/keys` (new first section, screenshots from the local demo),
      `command-line/troubleshooting`, `self-hosting/security-checklist#command-line-keys`,
      `developers/auth-and-sessions` ("Ways in" table).
- **Done when:** on a local stack, a terminal pairs through the browser in one run; the five cases
  "denied", "expired", "wrong key polling", "not an admin" and "sign-in too old" each behave as in
  the table; an old CLI build still pairs with a code.

### Phase 2: the operator command in the image

- [ ] Bundle `firstline-operator` (built like the CLI in the web image's `cli` stage) with
      `reset-two-factor`; the repository script calls the same code.
- [ ] Docs: `admin/users` ("Nobody in the app"), `self-hosting/running-your-server`.
- **Done when:** on a locally built production image, `docker exec ... firstline-operator
  reset-two-factor <email>` resets a test account, prints a code, writes the record and tells
  the admins.

### Phase 3: CLI sessions and account commands

Waits for the sessions plan's Phases 1 and 2 (session rows, browser limits). Until then, Phase 1's
browser-signed-in keys expire 12 hours after approval and have no account tools.

- [ ] A device sign-in makes a `cli` session row; token requests check it; limits from the
      sessions plan's settings; listed and ended in Where you're signed in.
- [ ] The **Account tools** scope on the approval page; `firstline accounts reset-two-factor`,
      then `end-sessions` once the sessions plan's Phase 1 is on `main`; the organization's reset
      rule through the web's own functions; log and person's record.
- [ ] Docs: `command-line/commands`, `admin/users`.
- **Done when:** under each of the three reset rules the command does what the web section does,
  with no browser step after sign-in; a code-paired key is refused; a session past its idle limit
  or ended from the list is refused at the next command.

## Coordinating with

- **Sessions plan** (`docs/features/sessions/plan.md`): Phase 3 here waits for its Phases 1 and 2
  and adds the `cli` kind to its table (D1 there). D5's "recent sign-in" reads the web session's
  sign-in time from its sessions table once that exists; until then from the session cookie's
  issue time.
- **Two-factor recovery** (on `main`): D6 and D7 call its server functions; no second copy of the
  reset logic.
- Do not hard-code migration numbers.

## Decisions

Kyle answered Q7 to Q10 on the "security-plans" board on 24 Dec 2026 (P7 to P10 in earlier
drafts). No questions are open.

| # | Question | Decided (Kyle, 24 Dec) |
| --- | --- | --- |
| Q7 | Keep the admin-made pairing code next to the link-and-code sign-in? | Keep both; code-and-link is the default (D9) |
| Q8 | Account tools in the CLI? | Changed from the plan's default. The two-step check is for signing the CLI in; after that the CLI session runs commands, account tools included, without approving each run. The reset rule, the session limits, ending it from the sessions list and the log stay (D6) |
| Q9 | How recent must the admin's sign-in be to approve? | 15 minutes, else confirm again (D5) |
| Q10 | Ship the operator's last-resort command inside the server image? | Yes, as `firstline-operator` (D7) |

## Rules for agents working on this

- One phase per branch off `origin/main`. Phases 1 and 3 change who can act as an admin: they wait
  for Kyle before `main`.
- Codes come from the cryptographic helper in `apps/web/lib/randomCodes.ts`; never `Math.random`.
- No emails, codes or tokens in logs; no 32+ character random-looking literals in tests.
- New admin routes need a rule in `apps/web/lib/demo/policy.ts`.
- Docs pages travel with the phase. Add new edge cases to the table in the same pull request.

## Tracking

| Phase | Status |
| --- | --- |
| 0 One way to create a key | Not started |
| 1 Device sign-in | Not started |
| 2 Operator command in the image | Not started |
| 3 CLI sessions and account commands | Waits for the sessions plan's Phases 1 and 2 |

Next task: Phase 0.

## Sources

- RFC 8628, OAuth 2.0 Device Authorization Grant: §3.2 (response fields), §3.5 (polling errors,
  `slow_down`), §5.1 (user code brute forcing), §5.4 (remote phishing), §5.5 (session spying), §5.6
  (non-confidential clients), §6.1 (the base-20 user code set): https://www.rfc-editor.org/rfc/rfc8628
- RFC 7523 (JWT client assertions) and RFC 7638 (JWK thumbprints), already used by the CLI's key
  pairing: https://www.rfc-editor.org/rfc/rfc7523, https://www.rfc-editor.org/rfc/rfc7638
- OWASP ASVS 5.0.0 V7.5.3 (further authentication before highly sensitive operations), V10.4
  (authorization server rules): https://github.com/OWASP/ASVS/tree/v5.0.0
- GitHub, "Authorizing OAuth apps" (device flow "used for headless apps, such as CLI tools"):
  https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps
- Microsoft, "Sign in interactively with the Azure CLI" (device code flow when no browser opens):
  https://learn.microsoft.com/en-us/cli/azure/authenticate-azure-cli-interactively
