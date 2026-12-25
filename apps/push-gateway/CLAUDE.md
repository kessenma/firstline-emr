# Push gateway (Go)

Central signer and forwarder for iPhone pushes and call rings. Spec:
`docs/features/push-gateway/contract.md` (change routes or shapes only through it). Plan:
`docs/features/push-gateway/plan.md`. Human docs: `README.md` here.

## Key files

- `main.go` — server start; any argument runs the CLI instead (`cli.go`)
- `config.go` — env, Apple key loading, static keys
- `server.go` — routes, auth, health, whoami, registration, rotate
- `push.go` — `/v1/push`: item checks (`checkItem`) and the worker pool (`sendAll`)
- `sender.go` — `Sender` interface, statuses and reasons
- `apns.go` — apns2 sender and the Apple answer → status map (`mapAPNsResponse`)
- `gorush.go` — Gorush sender (not the default; can't report dead tokens)
- `registry.go` — `installs.json`: flock + re-read + temp file + rename; reload on change
- `address.go` — address rules and the challenge fetch (public IPs only, dials the checked IP)
- `ratelimit.go` — 10/hour per client IP on the registration routes; `clientIP`
- `logsafe.go` — redacting log writer, `tokenTail`, `withoutAddress`

## Rules

- Go 1.23 (`golang:1.23-alpine` in the Dockerfile). Don't use newer APIs (`t.Context()`,
  `testing.B.Loop`, ...). Check with `docker run --rm golang:1.23-alpine` on a copy of the folder.
- Never log payloads, titles, bodies, data values, full tokens or keys. Log Apple failures with
  `tokenTail(token)` only, and HTTP client errors through `cleanToken(withoutAddress(err)...)`:
  apns2's errors quote the request URL, which holds the token. `TestLogsCarryNoSecrets` must stay
  green and cover new log lines.
- The registry keeps only the D6 fields (id, name, address, key_sha256, created_at, revoked_at,
  sandbox_allowed). No counts, last-used times or request logs.
- Keys: random, shown once, SHA-256 stored, compared with `sameHash` (constant time).
- Tests make keys, tokens and Apple `.p8` keys at run time. No 32+ character random-looking
  literals (secret scanners).
- Every new outbound fetch of an address given by a caller goes through `addressChecker`.

## Tests

`go vet ./... && go test ./...` (add `-race` when touching the worker pool or registry). Fakes:
`helpers_test.go` (Apple over HTTP/2 + TLS), `gorush_test.go` (Gorush), `registration_test.go`
(install site, fake resolver).
