# PowerSync article checks

Throwaway spike for the research.firstline.care article on self-hosting PowerSync. PowerSync's
docs, AI-written debugging notes and our commit history disagree in places. This folder checks
the article's claims against a real running service: the same image Firstline pins.

**Question:** on `journeyapps/powersync-service:1.32.4` with Postgres as source and bucket
storage, which of these claims hold: token lifetime, HS256 key encoding, publication name, views,
replication lock / redeploys? Two optional extras: a row in two buckets, and the bucket limit.

## Run

```sh
./run.sh            # all checks, about 3 minutes; tears the stack down afterwards
./run.sh auth lock  # only some phases (setup publication auth stdkey views order6 limit lock)
```

You need Docker and Node 22.5 or newer (`NODE_BIN` overrides the node path; the default is
Kyle's Mac). `run.sh` installs `client6/` (the real Node SDK, used only for check 6), runs
`run.mjs`, and always ends with `docker compose down -v`, listing anything `psart-` that is still
there. That list should be empty.

- `docker-compose.yml`: `psart-pg` (postgres:17, `wal_level=logical`, 127.0.0.1:56432),
  `psart-ps1` (127.0.0.1:56061), `psart-ps2` (127.0.0.1:56062, check 5 only), network
  `psart-net`, volume `psart-pgdata`. Bucket storage is Postgres (database `psart_storage` on the
  same server). Secrets are made up.
- `run.mjs`: needs no npm packages. It signs HS256 JWTs with `node:crypto` and talks to the
  service over raw HTTP (`POST /sync/stream`, NDJSON, `Authorization: Bearer`), sending bucket
  positions (`after`) the way an SDK does when it reconnects. Before each phase it writes
  `.run/config.yaml` and `.run/sync-rules.yaml`.
- `client6/check6.mjs`: `@powersync/node` 1.4.1 + `@powersync/common` 2.5.1 on `node:sqlite`
  (the versions `scripts/sync-rig` uses). Used for check 6 only.
- `results/results.json`: every observation. `results/logs/*.log`: the full service logs for
  each phase.

**Versions:** image `journeyapps/powersync-service:1.32.4@sha256:4b6ea04c510abac8fd3854690cfa0445224cc8327afa3328b125e60adfc91a77`
(the same tag and digest as `apps/powersync-server/Dockerfile`), Postgres 17.12, Node 26.12.1.
Run on 2026-12-31, macOS arm64. Data: 1,007 rows in `patients` (plus rows inserted during the run).

## Results

| # | Check | Observed (HTTP status / code / log line) | Verdict |
|---|---|---|---|
| 1 | Token lifetime | `exp-iat` of 23h → 200. Exactly 86400s → 200. 86401s → **401 `PSYNC_S2104` "Token must expire in a maximum of 86400 seconds, got 86401s"**. 25h → same error (`got 90000s`); 7d → same error (`got 604800s`). **`iat` 2h ago, exp in 1h → 200**; `iat` 23h ago, exp in 30 min → 200. Expired 5 min ago → 401 `PSYNC_S2103` "JWT has expired" | **VALIDATED** (24h cap, S2104). The docs line "JWTs older than 60 minutes are not accepted" is **INVALIDATED**: only `exp - iat` and `exp` count, not the token's age |
| 2a | Sign with base64url-decode(k) | 200 | **VALIDATED** |
| 2b | Sign with the literal `k` string | 401 `PSYNC_S2101` "signature verification failed" | **VALIDATED** |
| 2c | `k` written as standard base64 (`+ / =`) | Service starts normally (live in 1s, no warning). Signing with the decoded secret → **200**; signing with the literal string → 401 `PSYNC_S2101` "signature verification failed" | **PARTIAL**: no error at start or at auth. The decoder accepts both alphabets, so the mistake does no harm |
| 2 | Missing / wrong claims | No `kid` header → 401 `PSYNC_S2101` "Could not find an appropriate key in the keystore. The key is missing or no key matched the token KID". Wrong `kid` → same. Missing `aud` → 401 `PSYNC_S2105` `JWT payload is missing a required claim "aud"`. Wrong `aud` → 401 `PSYNC_S2105` `Unexpected "aud" claim value: "not-powersync"`. Missing `sub` → 401 `PSYNC_S2101` `JWT payload is missing a required claim "sub"`. Missing `iat` → 401 `PSYNC_S2101` (same message, "iat"). No token → 401 `PSYNC_S2106` "Authentication required" | **VALIDATED** (each is rejected with a distinct message) |
| 3 | Publication named `powersync_publication` only | Service starts and stays live. The log shows **once**, right at start: `error: [powersync_1_xxxx] Replication error [PSYNC_S1141] Publication 'powersync' does not exist. Run: CREATE PUBLICATION powersync FOR ALL TABLES…`. After that the log stays quiet while the service keeps retrying. Diagnostics also report the table as `not part of publication 'powersync'` (fatal). Clients get **500 `PSYNC_S2302` "No sync config available"**: no data, but not silent. After `CREATE PUBLICATION powersync FOR ALL TABLES`, it recovers **without a restart**: all 1,007 rows reach the client 6s later | **VALIDATED**: the name is fixed (`PUBLICATION_NAME = 'powersync'` in module-postgres) and the error is loud (S1141 in the log, S2302 to clients) |
| 4 | Bucket query `FROM` a view | Sync rules are accepted, with a warning only: `Table "public"."patients_v" not found.` (validate endpoint and diagnostics). The bucket exists with **count 0**, while the same query on the base table syncs 1,007 rows. After an INSERT plus an UPDATE, the table buckets get 2 PUTs each and the view bucket gets nothing | **VALIDATED** (the comment in `sync-rules.yaml`): a view syncs no rows, the rules deploy anyway, and the only sign is a warning |
| 5a | Second instance (rolling redeploy) | ps2 logs `info: [powersync_1_xxxx] [PSYNC_S1003] Replication stream is locked by another process, standing by.` (level **info**, not error). ps2 serves clients meanwhile: a client resuming through ps2 got the 1 new row that ps1 replicated. After a graceful `stop` of ps1, **ps2 replicates within 2s** (`Initial replication already done`) | **VALIDATED** (wording differs: Postgres storage says "is locked … standing by", not "has been locked") |
| 5b | `docker compose restart` of the instance | The client resumes from its positions with **0 data ops**, and 1 op after one insert. Log: `Initial replication already done`, same slot | **VALIDATED**: no re-download |
| 5c | Lock holder SIGKILLed, standby waiting | The standby keeps logging S1003 and takes over after **52s**. The lock expires after 60s (`DEFAULT_LOCK_TIMEOUT` in `PostgresLockManager`) | **VALIDATED** (the "up to a minute" in the S1003 docs) |
| 5d | Old practice: drop the slot on deploy | `error: [powersync_1_xxxx] Replication error Replication slot powersync_1_xxxx is missing` (no error code), then `Created replication slot powersync_2_xxxx`, a new snapshot and `Activated new replication stream`. Bucket names move from `1#all_patients[]` to `2#all_patients[]`. A client resuming from its positions received **1,035 PUTs for 1,035 rows**: a full re-download (op id 1036 → 2071) | **VALIDATED**: dropping the slot forces a full re-sync on every phone |
| 6 | Row in two buckets with different column lists | The server sends each bucket its own columns (raw stream: `{id,name}` and `{id,name,ward,note}`). In the client table (real SDK), the **bucket whose op came last wins, and the row is replaced, not merged**. Narrow bucket defined first: the row has every column. Wide bucket defined first: **`ward` and `note` are `null`**, also after a later UPDATE | **VALIDATED** (the rule in `sync-rules.yaml`: same column list in every bucket of a table). Which version wins depends on the order of the definitions |
| 7 | `max_buckets_per_connection: 3` | A user with 3 buckets syncs. A user with 4 buckets → **500 `PSYNC_S2305` "Too many buckets: 4 (limit of 3)"**; with 101 → `Too many buckets: 101 (limit of 3)`. The log adds `Buckets by bucket definition: per_patient: 4` | **VALIDATED** |

## Surprises

- **Tokens can be old.** The 60-minute line in the docs does not hold on 1.32.4. A token issued
  23h ago with 30 minutes left is accepted. The cap is on the lifetime (`exp - iat` ≤ 86400s,
  hard-coded as `token_max_expiration: '1d'`; the Supabase keys get 7 days + 20 minutes). The
  check allows 60s of clock skew (`clockTolerance: 60`).
- **Standard base64 in `k` works too.** The JWK decoder accepts `+ / =`, so a `k` written as
  standard base64 is not an error, at start or at auth. What matters is signing with the decoded
  bytes, not the `k` text.
- **A token without `kid` is rejected** when every configured key has a `kid` (as in Firstline's
  config). Only keys configured without a `kid` act as wildcards.
- **A missing `sub` or `iat` gives S2101, not a claim-specific code.** `aud` is the only claim
  with its own code (S2105).
- **`slot_name` in the config is ignored.** We configured `psart_slot`; the service created
  `powersync_1_xxxx`, then `powersync_2_xxxx` and so on, one per sync rules version.
  `apps/powersync-server/setup-database.sh` already says this. A script that drops a slot by its
  configured name drops nothing.
- **Changing the sync rules also re-downloads.** Each deploy of new rules got a new version
  prefix (`2#`, `3#`, `4#`) and a new slot. That is the same effect as dropping the slot, by
  design.
- **The publication error is logged once, then fixes itself.** S1141 appears a single time at
  start; afterwards only diagnostics and the clients' S2302 show anything is wrong. No restart is
  needed: the slot was created 5s after `CREATE PUBLICATION powersync`, so the replicator keeps
  retrying without logging it. (Seen on a first deploy only; we didn't test a publication
  removed under a running stream.)
- **S1003 is logged at info level**, so a log alert on `error` never sees it. The 52s takeover
  after a SIGKILL is the cost of a redeploy that kills the old container instead of stopping it.
- **`logging.format: text` had no effect**: the service logged `Configured logger with level
  "info" and format "json"`. Not an article claim.
- Every check printed the deprecation warning "Sync Rules (`bucket_definitions`) are deprecated
  and will be removed in the next major version … Migrate to Sync Streams".

## Not covered

- MongoDB bucket storage (its lock message is a different string), and the WebSocket / RSocket
  transport (the raw client uses HTTP streaming; check 6 uses the SDK's default).
- A publication dropped under a running replication stream, or a view made replicable another
  way.
