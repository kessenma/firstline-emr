# Web app environment audit (easy install, Phase 0)

Every environment variable the web container (`apps/web`) reads or is handed, sorted by what a
new install needs. Part of [easy-install-plan.md](easy-install-plan.md), Phase 0.

Checked on 2026-12-12 against `main` at `eec9f50`:

- reads: `grep -rhoE "process\.env\.[A-Z0-9_]+"` in `apps/web` (`.ts`, `.tsx`, `.js`, `.mjs`),
  plus `grep -rlw <NAME>` across `apps/web` and `packages/shared` for each name;
- handed in: the `web`, `migrate` and build-args blocks of `docker-compose.web.yml`. Coolify also
  passes every variable set on the resource through `env_file: ./.env`, so a variable doesn't have
  to be in the compose file to reach the container.

`NEXT_PUBLIC_*` values are compiled into the app at build time, in server code as well as browser
code. Changing one needs a rebuild, and one that isn't present at build time is empty at runtime.

## 1. Needed for a working install

| Variable | Class | What happens without it | Read in |
| --- | --- | --- | --- |
| `DATABASE_URL` | Generated (DB password) + internal host | First query throws | `db/connection.ts`; also the `migrate` service |
| `NEXTAUTH_SECRET` | Generated secret | Web sign-in fails (NextAuth needs it in production); mobile/JWT signing falls back to it | `lib/auth.ts` and 26 files |
| `NEXTAUTH_URL` | From the domain: `https://<app>` | Sign-in redirects and links in emails/QR codes are wrong | 16 files; `lib/org/serverUrl.ts` |
| `WEBAUTHN_RP_ID` | From the domain: `<app>` | Defaults to `localhost`: passkeys fail | `app/api/auth/webauthn/*` (6 files) |
| `WEBAUTHN_ORIGIN` | From the domain: `https://<app>` | Falls back to `NEXTAUTH_URL`, so optional when that is right | `app/api/auth/webauthn/*` (3 files) |
| `TOTP_ENCRYPTION_KEY` | Generated, **64 hex chars** | Two-factor (TOTP) setup and sign-in throw; a non-hex value is accepted and gives a wrong key (plan F3) | `lib/totp.ts` |
| `OBJECT_STORAGE_ENDPOINT` | From the storage domain, no `https://` | Uploads and media fail (`validateS3Config` returns null) | `utils/s3-config.ts`, `lib/storage/*` |
| `OBJECT_STORAGE_KEY`, `OBJECT_STORAGE_SECRET` | Generated, shared with RustFS | Same | same |
| `OBJECT_STORAGE_BUCKET` | Fixed value we pick, e.g. `firstline-media` (no code default) | Same | same |
| `OBJECT_STORAGE_REGION` | Fixed value: `us-east-1` | Defaults differ: `us-east-1` in `lib/storage/*` and the signed-URL route, `fra1` in `utils/s3-config.ts`. Set it explicitly | same |
| `NODE_ENV` | Fixed: `production` | Dev behaviour | 30 files |
| `PORT_ENV` → `PORT` | Fixed: `3000` | Compose has no port to publish | compose only; Next's standalone server reads `PORT` |

The starter compose file (plan Phase 1) can fill every row: secrets from Coolify's generated
`SERVICE_PASSWORD_*` / `SERVICE_BASE64_*` values (with the TOTP fix from Phase 0), domains from
`SERVICE_URL_*`, the rest as fixed values.

## 2. Domain-derived, optional

| Variable | Default when empty | Read in |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` (build) | Used by the OIDC route and the Rx order route, after `NEXTAUTH_URL` | `app/api/oidc/[...oidc]/route.ts`, `app/api/patient/[id]/medications/rx-order/route.ts` |
| `NEXTAUTH_URL_INTERNAL` | NextAuth uses `NEXTAUTH_URL` | read inside `next-auth` |
| `NEXT_PUBLIC_SITE_URL` | `https://firstline.care` for the announcement banner; `lib/org` helpers use `NEXTAUTH_URL` | `components/ui/AnnouncementBanner.tsx`, `lib/org/serverUrl.ts` |
| `PUBLIC_POWERSYNC_URL` | The app guesses `sync.<domain>` | `lib/org/profile.ts` |
| `APP_STORE_URL`, `PLAY_STORE_URL` | Built-in store links | `lib/org/serverUrl.ts`, `app/app/page.tsx` |

## 3. Optional, by feature

Missing values switch the feature off or make its route return an error; none of these stop the
app from booting (no import-time throws found; Phase 0 confirms by booting with only section 1).

| Feature | Variables |
| --- | --- |
| Email | `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS` |
| Telegram (patients) | `TELEGRAM_BOT_TOKEN`, `NEXT_PUBLIC_TELEGRAM_BOT_NAME` (build), `TELEGRAM_BOT_API_URL` |
| Notifications server / push | `NOTIFICATIONS_SERVER_URL`, `NEXT_PUBLIC_NOTIFICATIONS_SERVER_URL`, `GORUSH_URL`, `APNS_KEY_BASE64` (APNs check only), `FIRSTLINE_SERVICE_KEY` (shared with the notifications server) |
| Video calls | `LIVEKIT_URL`, `NEXT_PUBLIC_LIVEKIT_URL` (build), `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `NEXT_PUBLIC_APP_URL` |
| Translation | `TRANSLATION_SERVICE_URL`, `TRANSLATION_API_KEY`, `TRANSLATION_PORT`, `NEXT_PUBLIC_TRANSLATION_API_KEY` |
| Offline sync health check | `POWERSYNC_SERVICE_URL` |
| Analytics console link | `NEXT_PUBLIC_ANALYTICS_URL` (build), `ANALYTICS_PASSPHRASE` |
| Storage console link | `NEXT_PUBLIC_RUSTFS_CONSOLE_URL` (build) |
| Storage usage bar | `OBJECT_STORAGE_QUOTA_BYTES`, `OBJECT_STORAGE_BROWSE_PREFIX` |
| SSO (Zitadel / OIDC) | `OIDC_ISSUER_URL`, `OIDC_PROVIDER_SECRET`, `OIDC_ZITADEL_CLIENT_ID`, `OIDC_ZITADEL_CLIENT_SECRET`, `ZITADEL_DOMAIN`, `ZITADEL_CALLBACK_URL`, `ZITADEL_MASTERKEY`, `ZITADEL_VERSION` |
| Two-factor policy | `REQUIRE_2FA_LOGIN`, `TWO_FA_GRACE_PERIOD_DAYS`, `CROSS_DEVICE_PASSKEY_AUTH`, `SKIP_2FA_IN_DEV` |
| Passkeys on Android | `WEBAUTHN_ANDROID_ORIGIN`, `WEBAUTHN_RP_NAME` |
| Mobile JWT secret | `JWT_SECRET` (falls back to `NEXTAUTH_SECRET`) |
| Telegram intake form | `NEXT_PUBLIC_PATIENT_INTAKE_FORM_CRYPTO_ENCRYPTION` (build) |
| Polling transport | `NEXT_PUBLIC_WEBSOCKET_URL` |
| Deploy alerts (`migrate` service) | `TELEGRAM_OPS_BOT_TOKEN`, `TELEGRAM_OPS_CHAT_ID` |

## 4. Handed to the container but never read by the web app

| Variable | Notes |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | No Google sign-in code. `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is also a build arg in compose and `apps/web/Dockerfile` |
| `JWT_REFRESH_SECRET` | No reads. The docs list it as required |
| `POWERSYNC_JWT_SECRET` | No reads (PowerSync tokens are signed with `JWT_SECRET`) |
| `RUSTFS_CONSOLE_URL`, `RUSTFS_CONSOLE_USERNAME`, `RUSTFS_CONSOLE_PASSWORD` | No reads. The admin storage link reads `NEXT_PUBLIC_RUSTFS_CONSOLE_URL` instead, which compose doesn't pass at build time |
| `ANALYTICS_URL` | No reads. The analytics link reads `NEXT_PUBLIC_ANALYTICS_URL` |
| `OBJECT_STORAGE_CDN_ENDPOINT` | No reads in the web app |

Removing these from `docker-compose.web.yml` changes nothing at runtime: Coolify still passes any
value set on the resource through `.env`.

## 5. Scripts and development only

`DEMO_PASSWORD` (`scripts/seed-demo.ts`), `NEXT_PUBLIC_BASE_URL` (`scripts/test-email-check.ts`),
`PGHOST`/`PGUSER`/`PGPASSWORD`/`PGDATABASE`/`PGSSLMODE` (`db/diagnose-connection.ts`,
`lib/backup/zitadelDump.ts`), `NEXT_PHASE` (set by Next during builds), `MONGODB_URI`
(`lib/mongodb.js`, which nothing imports).

## 6. Fallbacks that point at firstline.care

A self-hosted install that leaves these unset links to Firstline's own servers (plan F7):

| Where | Fallback |
| --- | --- |
| `components/adminDashboard/sections/image-storage/useImageStorageViewModel.ts` | `https://storage-admin.firstline.care` |
| `components/adminDashboard/sections/analytics/useAnalyticsViewModel.ts` | `https://analytics.dev.firstline.care/login` |
| `app/api/auth/verify/zitadel/route.ts`, `lib/backup/zitadelDump.ts` | `identity.firstline.care` |
| `lib/oidc-provider.ts` | `https://firstline.care` issuer, `https://identity.firstline.care/...` callback |
| `app/api/oidc/[...oidc]/route.ts` | `https://firstline.care` |
| `lib/server/videoCall.ts` | `https://firstline.care` |
| `components/ui/AnnouncementBanner.tsx` | `https://firstline.care` |

Links to the product website (footer, "About", signup success) are intended and not listed.
`lib/jwt-config.ts` uses `https://firstline.care` as a token issuer string that must match the
PowerSync config; it is a name, not an address, and is fine as is.

## Follow-ups (for the plan)

- [ ] Remove the section 4 variables from `docker-compose.web.yml` (and the Google build arg from
      `apps/web/Dockerfile`).
- [ ] Fix `apps/docs/content/docs/services/web.mdx`: `JWT_SECRET` optional, `JWT_REFRESH_SECRET`
      unused, storage/analytics console links are build-time `NEXT_PUBLIC_*` values.
- [ ] One default for `OBJECT_STORAGE_REGION` (`us-east-1`, matching RustFS's compose default).
- [ ] Section 6 fallbacks: derive from `NEXTAUTH_URL` or hide the link when unset (Phase 5).
- [ ] Delete `lib/mongodb.js`.
- [ ] Boot test with only section 1 set (Phase 0 "Done when").
