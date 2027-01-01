// Docs: https://docs.firstline.care/self-hosting/domains/ https://docs.firstline.care/services/web/
// packages/shared/src/server-config/registry.ts
//
// Every environment variable a Firstline server reads, in one list.
//
// Used by the admin dashboard's Server setup section (what's set, what's
// missing), the public /install page, and tests that keep this list, the
// starter compose file and the code in step. When you add a variable to the
// code, add it here too: apps/web/lib/server-config/registry.test.ts fails
// otherwise.

/** How much a server needs a feature. */
export type ConfigLevel = "required" | "recommended" | "optional";

/**
 * Where the installer gets the value:
 * - generated: a random secret Coolify creates
 * - domain: worked out from the domain the admin types
 * - fixed: a sensible default the installer writes
 * - you: only the admin can supply it (an API key, a bot token)
 */
export type ConfigSource = "generated" | "domain" | "fixed" | "you";

/** Container that reads the variable. */
export type ConfigService = "web" | "telegram-bots" | "migrate";

export type ConfigFeatureId =
  | "core"
  | "storage"
  | "email"
  | "staff-bot"
  | "patient-telegram"
  | "push"
  | "video-calls"
  | "translation"
  | "offline-sync"
  | "sso"
  | "admin-consoles"
  | "sign-in-policy"
  | "app-links"
  | "deploy-alerts"
  | "openemr"
  | "medgemma";

export interface ConfigFeature {
  id: ConfigFeatureId;
  label: string;
  level: ConfigLevel;
  /** One plain sentence: what the feature gives the organization. */
  summary: string;
  /** What staff or patients notice when it is off. */
  whenOff: string;
  /** Path on docs.firstline.care. */
  docs?: string;
}

export interface ConfigVar {
  name: string;
  feature: ConfigFeatureId;
  /**
   * required: the feature doesn't work without it.
   * optional: the feature works without it (there is a fallback).
   */
  need: "required" | "optional";
  source: ConfigSource;
  secret: boolean;
  /** NEXT_PUBLIC_*: compiled in at build time, so changing it needs a redeploy. */
  buildTime?: boolean;
  services: ConfigService[];
  description: string;
  /** Example value (never a real secret). */
  example?: string;
  /** What the app does when the variable is empty. */
  fallback?: string;
  /**
   * Shown only as set or not, never as a hint of its value (a key whose fingerprint
   * Server Setup shows among its checks instead).
   */
  noHint?: boolean;
  /** Another variable that stands in for this one when set (a key file instead of the key). */
  orSetting?: string;
}

export const CONFIG_FEATURES: readonly ConfigFeature[] = [
  {
    id: "core",
    label: "Web app and database",
    level: "required",
    summary: "Sign-in, patient records and everything else in the web app.",
    whenOff: "Nothing works.",
    docs: "/services/web/",
  },
  {
    id: "storage",
    label: "File storage",
    level: "required",
    summary: "Photos, documents, voice notes and backups, kept on your own server.",
    whenOff: "Uploads and media fail.",
    docs: "/services/object-storage/",
  },
  {
    id: "patient-telegram",
    label: "Patient Telegram bot",
    level: "required",
    summary:
      "How patients and families talk with the care team. You create the bot in Telegram; the installer asks for its token and reads its name.",
    whenOff: "Patients and families can't message the care team.",
    docs: "/services/telegram-bot/",
  },
  {
    id: "email",
    label: "Email",
    level: "recommended",
    summary: "Sign-up confirmations, account approvals and password resets by email.",
    whenOff: "No emails are sent; an admin resets passwords by hand.",
    docs: "/services/web/#environment-variables",
  },
  {
    id: "staff-bot",
    label: "Staff Telegram bot",
    level: "recommended",
    summary:
      "Staff get their notices in Telegram when Firstline is closed. The way to reach staff on your own server.",
    whenOff: "Staff only see notices while Firstline is open.",
    docs: "/services/staff-bot/",
  },
  {
    id: "push",
    label: "iPhone push notifications",
    level: "optional",
    summary:
      "Staff iPhones get notices and call rings through Firstline's push gateway, which signs them for Apple. Off until an admin turns it on (Notifications → iPhone Push).",
    whenOff: "Staff get their notices through the staff Telegram bot, or only while Firstline is open.",
    docs: "/services/push-gateway/",
  },
  {
    id: "video-calls",
    label: "Video calls",
    level: "optional",
    summary: "Staff-to-staff and patient video calls through your own LiveKit server.",
    whenOff: "The call buttons are hidden.",
    docs: "/services/video-calls/",
  },
  {
    id: "translation",
    label: "Translation",
    level: "optional",
    summary: "Translate messages on your own server.",
    whenOff: "Messages show in the language they were written in.",
    docs: "/services/translation/",
  },
  {
    id: "offline-sync",
    label: "Offline sync (iPhone app)",
    level: "optional",
    summary: "The iPhone app keeps working without a connection and syncs later.",
    whenOff: "The app needs a connection.",
    docs: "/services/offline-sync/",
  },
  {
    id: "sso",
    label: "Single sign-on",
    level: "optional",
    summary: "Sign in through your organization's identity provider (Zitadel).",
    whenOff: "Staff sign in with email and password or a passkey.",
    docs: "/services/auth/",
  },
  {
    id: "admin-consoles",
    label: "Admin console links",
    level: "optional",
    summary: "Links from the admin dashboard to the storage and analytics consoles.",
    whenOff: "The links are hidden or point nowhere useful.",
    docs: "/services/auth/",
  },
  {
    id: "sign-in-policy",
    label: "Sign-in policy",
    level: "optional",
    summary: "Require two-factor sign-in, and passkeys in the Android app.",
    whenOff: "Two-factor stays a choice for each person.",
    docs: "/self-hosting/security-checklist/#sign-in-settings",
  },
  {
    id: "app-links",
    label: "Addresses and app links",
    level: "optional",
    summary: "Extra addresses for the app, store links and the oldest app build allowed; all have working defaults.",
    whenOff: "Defaults are used.",
  },
  {
    id: "deploy-alerts",
    label: "Deploy alerts",
    level: "optional",
    summary: "A Telegram message when a deploy stops on a database change that needs a person.",
    whenOff: "Check the deployment log in Coolify.",
  },
  {
    id: "openemr",
    label: "OpenEMR connection",
    level: "optional",
    summary: "Connect an OpenEMR server to pull its patients and send patients to it.",
    whenOff: "Export and import by file still work; connecting to a server is off.",
    docs: "/openemr/",
  },  {
    id: "medgemma",
    label: "MedGemma (optional model)",
    level: "optional",
    summary:
      "Suggests a specialty at triage from your organization's list, from a model you run on your own machine. Suggestions only: a person picks.",
    whenOff: "MedGemma buttons show greyed with a link to the docs; triage picks by hand.",
    docs: "/admin/medgemma/",
  },

];

const W: ConfigService[] = ["web"];
const B: ConfigService[] = ["telegram-bots"];
const WN: ConfigService[] = ["web", "telegram-bots"];

export const CONFIG_VARS: readonly ConfigVar[] = [
  // core
  { name: "DATABASE_URL", feature: "core", need: "required", source: "generated", secret: true, services: ["web", "telegram-bots", "migrate"], description: "Postgres connection string.", example: "postgresql://firstline:…@postgres:5432/firstline" },
  { name: "NEXTAUTH_SECRET", feature: "core", need: "required", source: "generated", secret: true, services: W, description: "Signs sign-in sessions." },
  { name: "NEXTAUTH_URL", feature: "core", need: "required", source: "domain", secret: false, services: W, description: "The address people use to open Firstline.", example: "https://emr.example.org" },
  { name: "TOTP_ENCRYPTION_KEY", feature: "core", need: "required", source: "generated", secret: true, services: W, description: "Encrypts authenticator-app secrets. 64 hex characters, or any random string of 32+ characters.", fallback: "Two-factor setup fails." },
  { name: "WEBAUTHN_RP_ID", feature: "core", need: "required", source: "domain", secret: false, services: W, description: "Passkey domain: the host name only.", example: "emr.example.org", fallback: "localhost: passkeys fail." },
  { name: "WEBAUTHN_ORIGIN", feature: "core", need: "optional", source: "domain", secret: false, services: W, description: "Passkey origin.", example: "https://emr.example.org", fallback: "NEXTAUTH_URL." },
  { name: "NODE_ENV", feature: "core", need: "required", source: "fixed", secret: false, services: WN, description: "Always production on a server.", example: "production" },
  { name: "PORT_ENV", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "Port the web container listens on (docker-compose.web.yml only).", example: "3000", fallback: "3000." },
  { name: "NEXT_PUBLIC_API_URL", feature: "core", need: "optional", source: "domain", secret: false, buildTime: true, services: W, description: "Public address, compiled into the app.", example: "https://emr.example.org", fallback: "NEXTAUTH_URL where it matters." },
  { name: "NEXTAUTH_URL_INTERNAL", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "Address the server uses to reach itself.", fallback: "NEXTAUTH_URL." },
  { name: "SEND_HSTS", feature: "core", need: "optional", source: "you", secret: false, services: W, description: "Set to false to stop telling browsers that this address is https-only (the Strict-Transport-Security header). Only for an address that must also answer over plain http.", example: "false", fallback: "On: sent with every answer to a request that arrived over https." },
  { name: "FIRSTLINE_SERVICE_KEY", feature: "core", need: "required", source: "generated", secret: true, services: WN, description: "Shared key between the web app and the telegram-bots container." },
  { name: "JWT_SECRET", feature: "core", need: "optional", source: "generated", secret: true, services: W, description: "Signs iPhone app sign-in tokens.", fallback: "NEXTAUTH_SECRET." },
  { name: "FIRSTLINE_SETUP_CODE", feature: "core", need: "optional", source: "generated", secret: true, services: W, description: "One-time code the first admin enters on the Setup page.", fallback: "Anyone who opens the empty server first can become admin." },
  { name: "SOURCE_COMMIT", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "The commit this server runs. Coolify sets it on every deploy.", fallback: "Server Setup shows the version as unknown." },
  { name: "COOLIFY_BRANCH", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "The branch Coolify deploys. Coolify sets it.", fallback: "No update check." },
  { name: "FIRSTLINE_UPDATE_CHECK", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "Set to off to stop the daily check for newer commits on GitHub.", fallback: "On. It sends GitHub only the repository, branch and commit." },
  { name: "FIRSTLINE_COOLIFY_URL", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "Coolify's dashboard address, for the Open Coolify button in the admin dashboard. The installer sets it; change it if you give Coolify a domain.", example: "https://coolify.example.org", fallback: "No Open Coolify button." },
  { name: "FIRSTLINE_COOLIFY_RESOURCE_PATH", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "Path of the Firstline resource inside Coolify, so the button can open its environment variables. The installer sets it.", example: "/project/…/environment/…/application/…", fallback: "The button opens Coolify's start page." },
  { name: "FIRSTLINE_UPDATE_REPO", feature: "core", need: "optional", source: "fixed", secret: false, services: W, description: "The GitHub repository to compare with, if you deploy a fork.", example: "your-org/firstline-emr", fallback: "kessenma/firstline-emr." },
  { name: "DEMO_MODE", feature: "core", need: "optional", source: "you", secret: false, services: W, description: "Only for a public demo server that holds made-up patients. Leave it unset on your server; on its own it changes nothing.", fallback: "Off." },
  { name: "UI_LANGUAGES", feature: "core", need: "optional", source: "you", secret: false, services: W, description: "Languages offered to staff, as codes: en, ar, de. German and Arabic are machine drafts and carry a draft label. Set it to en to offer English only. Read when the app is built and when it runs.", example: "en", fallback: "English, Arabic and German (en,ar,de)." },
  { name: "PATIENT_DRAFT_LANGUAGES", feature: "core", need: "optional", source: "you", secret: false, services: W, description: "Machine-drafted patient languages this server offers to patients, by name. Today only German. Set, it decides German on this server whatever the admin switch says; set it empty to keep German off. Read when the app runs.", example: "German", fallback: "German follows the admin's switch for patient languages: on unless an admin turns it off." },
  { name: "DEMO_REVIEWER_PASSWORD", feature: "core", need: "optional", source: "you", secret: true, services: W, description: "Only on a public demo server: the password of one extra admin account for app-store reviewers, recreated at every reset. Ignored everywhere else.", fallback: "No reviewer account." },
  { name: "ALLOW_TEST_ACCOUNTS_ON", feature: "core", need: "optional", source: "you", secret: false, services: W, description: "Only for a test server that holds no real patients: set it to that server's own address to let the firstline command make temporary test accounts there. Leave it unset on your server. Ignored on a demo server and when it names another address.", example: "https://test.emr.example.org", fallback: "Off: no test accounts can be made or used." },

  // storage
  { name: "OBJECT_STORAGE_ENDPOINT", feature: "storage", need: "required", source: "domain", secret: false, services: WN, description: "Storage host name, without https://.", example: "storage.emr.example.org" },
  { name: "OBJECT_STORAGE_KEY", feature: "storage", need: "required", source: "generated", secret: true, services: WN, description: "Storage access key (same value in the storage service)." },
  { name: "OBJECT_STORAGE_SECRET", feature: "storage", need: "required", source: "generated", secret: true, services: WN, description: "Storage secret key (same value in the storage service)." },
  { name: "OBJECT_STORAGE_BUCKET", feature: "storage", need: "required", source: "fixed", secret: false, services: WN, description: "Bucket name.", example: "firstline-media" },
  { name: "OBJECT_STORAGE_REGION", feature: "storage", need: "optional", source: "fixed", secret: false, services: WN, description: "Storage region.", example: "us-east-1", fallback: "us-east-1." },
  { name: "FIRSTLINE_STORAGE_KEY", feature: "storage", need: "required", source: "generated", secret: true, noHint: true, orSetting: "FIRSTLINE_STORAGE_KEY_FILE", services: WN, description: "Encrypts every file the server stores (each file's own key is locked with it). 64 hex characters, or any random string of 32+ characters. The same value in the web app and the telegram-bots container. Keep a copy offline: stored files can't be opened without it. Server Setup shows its fingerprint.", fallback: "New files are refused; files stored before still open." },
  { name: "FIRSTLINE_STORAGE_KEY_FILE", feature: "storage", need: "optional", source: "you", secret: false, services: WN, description: "Instead of FIRSTLINE_STORAGE_KEY: the path of a file that holds the key (a Docker secret or a separate volume). Set one of the two, not both.", example: "/run/secrets/firstline_storage_key", fallback: "FIRSTLINE_STORAGE_KEY." },
  { name: "FIRSTLINE_STORAGE_KEY_PREVIOUS", feature: "storage", need: "optional", source: "you", secret: true, noHint: true, services: W, description: "Only while rotating the file encryption key: the key used before. Files on it still open while a background job moves each of them to FIRSTLINE_STORAGE_KEY. Remove it when Server Setup says no file is left on it.", fallback: "Files open only with FIRSTLINE_STORAGE_KEY." },
  { name: "FIRSTLINE_STORAGE_JOB_MB_PER_SECOND", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "How fast the background job that encrypts stored files may read from storage, in megabytes a second. 0 means no limit.", example: "8", fallback: "8 megabytes a second." },
  { name: "OBJECT_STORAGE_QUOTA_BYTES", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "Storage budget for the admin usage bar, in bytes.", example: "53687091200" },
  { name: "BACKUP_UPLOAD_MAX_GB", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "Largest backup the admin dashboard accepts, in gigabytes. It is sent in parts, so no request holds the whole file.", example: "50", fallback: "50." },
  { name: "BACKUP_SINGLE_UPLOAD_MAX_MB", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "Largest backup accepted in one request (the Setup page, the iPhone app), in megabytes. The server holds such a file in memory while it reads it.", example: "500", fallback: "500." },
  { name: "UPLOAD_MAX_PHOTO_MB", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "Largest photo accepted for a patient chat, a staff conversation or a profile, in megabytes.", example: "25", fallback: "25." },
  { name: "UPLOAD_MAX_AUDIO_MB", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "Largest voice note or video-call recording accepted, in megabytes.", example: "100", fallback: "100." },
  { name: "UPLOAD_MAX_DOCUMENT_MB", feature: "storage", need: "optional", source: "you", secret: false, services: W, description: "Largest file accepted for a patient chart (a photo or a scanned document) or attached to a staff conversation, in megabytes.", example: "50", fallback: "50." },
  { name: "OBJECT_STORAGE_BROWSE_PREFIX", feature: "storage", need: "optional", source: "fixed", secret: false, services: W, description: "Folder the admin storage browser starts in." },

  // email
  { name: "RESEND_API_KEY", feature: "email", need: "required", source: "you", secret: true, services: W, description: "API key from resend.com." },
  { name: "EMAIL_FROM_ADDRESS", feature: "email", need: "optional", source: "you", secret: false, services: W, description: "Sender address, on a domain verified in Resend.", example: "Firstline <no-reply@example.org>" },

  // staff bot
  { name: "STAFF_BOT_TOKEN", feature: "staff-bot", need: "required", source: "you", secret: true, services: WN, description: "Token of a bot you create in Telegram's @BotFather, separate from the patient bot. Its name is read from Telegram, so there's no name setting." },
  { name: "STAFF_BOT_MAX_PER_SECOND", feature: "staff-bot", need: "optional", source: "fixed", secret: false, services: B, description: "Sending limit.", fallback: "25 messages a second." },
  { name: "PUBLIC_URL", feature: "staff-bot", need: "required", source: "domain", secret: false, services: WN, description: "Address used in the bots' Open buttons.", example: "https://emr.example.org" },

  // patient Telegram
  { name: "TELEGRAM_BOT_TOKEN", feature: "patient-telegram", need: "required", source: "you", secret: true, services: WN, description: "Token of the patient bot from @BotFather." },
  { name: "NEXT_PUBLIC_TELEGRAM_BOT_NAME", feature: "patient-telegram", need: "required", source: "you", secret: false, buildTime: true, services: W, description: "The patient bot's username, without @. The installer reads it from Telegram.", example: "ExampleClinicBot" },
  { name: "TELEGRAM_BOT_API_URL", feature: "patient-telegram", need: "optional", source: "you", secret: false, services: WN, description: "Your own Telegram Bot API server, if you run one.", fallback: "api.telegram.org." },
  { name: "TELEGRAM_BOTS_URL", feature: "patient-telegram", need: "optional", source: "fixed", secret: false, services: W, description: "Where the web app reaches the telegram-bots container (its health check).", fallback: "http://telegram-bots:8080." },

  // push through the push gateway (docs/features/push-gateway)
  { name: "PUSH_GATEWAY_ENABLED", feature: "push", need: "optional", source: "fixed", secret: false, services: W, description: "true turns iPhone push on at start (the installer sets it when you say yes); otherwise the admin's switch decides.", fallback: "Off until an admin turns it on." },
  { name: "PUSH_GATEWAY_KEY", feature: "push", need: "optional", source: "you", secret: true, services: W, description: "A push gateway key issued by hand. Wins over the key the server gets by registering itself." },
  { name: "PUSH_GATEWAY_URL", feature: "push", need: "optional", source: "fixed", secret: false, services: W, description: "The push gateway's address.", fallback: "https://push.firstline.care." },
  { name: "PUSH_TOPIC", feature: "push", need: "optional", source: "you", secret: false, services: W, description: "The bundle id of your own copy of the iPhone app, if you publish one. The push gateway must allow it too.", example: "org.example.emr", fallback: "care.firstline (the App Store app)." },

  // video calls
  { name: "LIVEKIT_URL", feature: "video-calls", need: "required", source: "you", secret: false, services: W, description: "Your LiveKit server, server side.", example: "wss://calls.example.org" },
  { name: "NEXT_PUBLIC_LIVEKIT_URL", feature: "video-calls", need: "required", source: "you", secret: false, buildTime: true, services: W, description: "Your LiveKit server, for browsers.", example: "wss://calls.example.org" },
  { name: "LIVEKIT_API_KEY", feature: "video-calls", need: "required", source: "you", secret: true, services: W, description: "LiveKit API key." },
  { name: "LIVEKIT_API_SECRET", feature: "video-calls", need: "required", source: "you", secret: true, services: W, description: "LiveKit API secret." },
  { name: "NEXT_PUBLIC_APP_URL", feature: "video-calls", need: "optional", source: "domain", secret: false, buildTime: true, services: W, description: "Address used in call invite links.", fallback: "NEXTAUTH_URL." },

  // translation
  { name: "TRANSLATION_SERVICE_URL", feature: "translation", need: "required", source: "fixed", secret: false, services: W, description: "Where the web app reaches the translation service.", example: "http://translation-service:9000" },
  { name: "TRANSLATION_API_KEY", feature: "translation", need: "required", source: "generated", secret: true, services: W, description: "Shared key with the translation service." },
  { name: "TRANSLATION_PORT", feature: "translation", need: "optional", source: "fixed", secret: false, services: W, description: "Translation service port.", fallback: "9000." },
  { name: "NEXT_PUBLIC_TRANSLATION_API_KEY", feature: "translation", need: "optional", source: "fixed", secret: false, buildTime: true, services: W, description: "Only checked for being set: the admin translation section shows it as configured." },

  // offline sync
  { name: "PUBLIC_POWERSYNC_URL", feature: "offline-sync", need: "optional", source: "domain", secret: false, services: W, description: "Sync address for the iPhone app.", fallback: "sync.<your domain>." },
  { name: "POWERSYNC_SERVICE_URL", feature: "offline-sync", need: "optional", source: "fixed", secret: false, services: W, description: "Where the web app checks the sync service's health." },

  // SSO
  { name: "OIDC_ISSUER_URL", feature: "sso", need: "required", source: "domain", secret: false, services: W, description: "Issuer address of Firstline's sign-in provider." },
  { name: "OIDC_PROVIDER_SECRET", feature: "sso", need: "required", source: "generated", secret: true, services: W, description: "Signs sign-in provider cookies." },
  { name: "OIDC_ZITADEL_CLIENT_ID", feature: "sso", need: "required", source: "you", secret: false, services: W, description: "Zitadel client ID." },
  { name: "OIDC_ZITADEL_CLIENT_SECRET", feature: "sso", need: "required", source: "you", secret: true, services: W, description: "Zitadel client secret." },
  { name: "OIDC_SIGNING_KEY", feature: "sso", need: "optional", source: "you", secret: true, services: W, description: "RSA private key (PEM, base64 PEM or JWK) that signs sign-in ID tokens.", fallback: "A key generated once and stored in the database, encrypted with TOTP_ENCRYPTION_KEY." },
  { name: "ZITADEL_DOMAIN", feature: "sso", need: "required", source: "you", secret: false, services: W, description: "Zitadel host name." },
  { name: "ZITADEL_CALLBACK_URL", feature: "sso", need: "optional", source: "domain", secret: false, services: W, description: "Zitadel's callback address; admin sign-in sends codes only to it (comma-separated for several).", fallback: "https://<ZITADEL_DOMAIN>/ui/login/login/externalidp/callback." },
  { name: "ZITADEL_MASTERKEY", feature: "sso", need: "optional", source: "you", secret: true, services: W, description: "Lets backups include the identity database." },
  { name: "ZITADEL_VERSION", feature: "sso", need: "optional", source: "fixed", secret: false, services: W, description: "Zitadel version, recorded in backups." },

  // admin consoles
  { name: "NEXT_PUBLIC_RUSTFS_CONSOLE_URL", feature: "admin-consoles", need: "optional", source: "domain", secret: false, buildTime: true, services: W, description: "Storage console address." },
  { name: "NEXT_PUBLIC_ANALYTICS_URL", feature: "admin-consoles", need: "optional", source: "domain", secret: false, buildTime: true, services: W, description: "Analytics console address." },
  { name: "ANALYTICS_PASSPHRASE", feature: "admin-consoles", need: "optional", source: "you", secret: true, services: W, description: "Passphrase shown to admins for the analytics console." },

  // sign-in policy
  { name: "REQUIRE_2FA_LOGIN", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Require two-factor sign-in.", example: "true" },
  { name: "TWO_FA_GRACE_PERIOD_DAYS", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Days staff have to set up two-factor.", example: "7" },
  { name: "CROSS_DEVICE_PASSKEY_AUTH", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Allow signing in on one device with a passkey on another." },
  { name: "WEBAUTHN_ANDROID_ORIGIN", feature: "sign-in-policy", need: "optional", source: "fixed", secret: false, services: W, description: "Android app signature for passkeys." },
  { name: "WEBAUTHN_RP_NAME", feature: "sign-in-policy", need: "optional", source: "fixed", secret: false, services: W, description: "Name shown in passkey prompts.", fallback: "Firstline." },
  { name: "SKIP_2FA_IN_DEV", feature: "sign-in-policy", need: "optional", source: "fixed", secret: false, services: W, description: "Development only. Leave false on a server.", example: "false" },
  { name: "SIGN_IN_FREE_TRIES", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Wrong passwords or codes in a row an account gets before every further try waits (30 seconds, then doubling).", example: "10", fallback: "10." },
  { name: "SIGN_IN_MAX_WAIT_MINUTES", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Longest wait between two sign-in tries once waits have started.", example: "60", fallback: "60." },
  { name: "SIGN_IN_LOCK_AFTER", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Wrong passwords or codes in a row after which the account is locked until an admin clears it or the password is reset (at most 100).", example: "100", fallback: "100." },
  { name: "SIGN_IN_ADDRESS_TRIES", feature: "sign-in-policy", need: "optional", source: "you", secret: false, services: W, description: "Wrong sign-in tries per client address and hour before that address waits. The address is the last X-Forwarded-For entry: set it only behind exactly one proxy of your own.", example: "50", fallback: "Addresses are not counted (0)." },

  // app links
  { name: "NEXT_PUBLIC_SITE_URL", feature: "app-links", need: "optional", source: "domain", secret: false, buildTime: true, services: W, description: "Public address used by a few links.", fallback: "NEXTAUTH_URL (some older links use firstline.care)." },
  { name: "APP_STORE_URL", feature: "app-links", need: "optional", source: "fixed", secret: false, services: W, description: "iPhone app link on the 'Use the app' page." },
  { name: "PLAY_STORE_URL", feature: "app-links", need: "optional", source: "fixed", secret: false, services: W, description: "Android app link on the 'Use the app' page." },
  { name: "PHONE_MIN_BUILD_IOS", feature: "app-links", need: "optional", source: "you", secret: false, services: W, description: "Lowest iPhone app build allowed to sync: the number in brackets (143 in 1.0.142 (143)). A phone on a lower build is asked to update. Admin dashboard, Phone Builds, shows each phone's build.", example: "143", fallback: "No minimum: every build syncs." },
  { name: "PHONE_MIN_BUILD_ANDROID", feature: "app-links", need: "optional", source: "you", secret: false, services: W, description: "Lowest Android app build allowed to sync (the number in brackets). A phone on a lower build is asked to update.", example: "143", fallback: "No minimum: every build syncs." },
  { name: "NEXT_PUBLIC_NEXTAUTH_URL", feature: "app-links", need: "optional", source: "domain", secret: false, buildTime: true, services: W, description: "Address used in patient intake links.", fallback: "The browser's address." },

  // deploy alerts
  { name: "TELEGRAM_OPS_BOT_TOKEN", feature: "deploy-alerts", need: "required", source: "you", secret: true, services: ["migrate"], description: "Bot that posts deploy problems." },
  { name: "FHIR_CONNECTION_KEY", feature: "openemr", need: "required", source: "generated", secret: true, services: W, description: "Encrypts the connected server's key and sign-in. 64 hex characters, or any random string of 32+ characters.", fallback: "Connecting to another server is off." },

  // MedGemma (docs/features/medgemma, D2): the one model connection. Where it runs, the schedule and the switches are admin settings.
  { name: "MEDGEMMA_URL", feature: "medgemma", need: "required", source: "you", secret: false, services: W, description: "Address of an OpenAI-compatible model server running MedGemma (llama.cpp server or Ollama), without /v1.", example: "http://10.0.0.5:8080", fallback: "MedGemma is not connected: its buttons show greyed." },
  { name: "MEDGEMMA_API_KEY", feature: "medgemma", need: "optional", source: "you", secret: true, services: W, description: "Key the model server asks for, sent as a Bearer token.", fallback: "No key is sent." },
  { name: "MEDGEMMA_MODEL", feature: "medgemma", need: "optional", source: "you", secret: false, services: W, description: "Model name sent with each request (Ollama needs it; llama.cpp server ignores it).", example: "medgemma2:e4b", fallback: "The server's own model." },
  { name: "MEDGEMMA_HOLD_TOKEN", feature: "medgemma", need: "optional", source: "you", secret: true, services: W, description: "Token a deploy script sends to POST /api/medgemma/hold to pause MedGemma suggestions while it builds (30 minutes at most).", fallback: "No hold route (it answers 404); the memory check still pauses a batch while a build runs." },
  { name: "TELEGRAM_OPS_CHAT_ID", feature: "deploy-alerts", need: "required", source: "you", secret: false, services: ["migrate"], description: "Chat the deploy alerts go to." },
];

export function configFeature(id: ConfigFeatureId): ConfigFeature {
  const f = CONFIG_FEATURES.find((x) => x.id === id);
  if (!f) throw new Error(`unknown config feature ${id}`);
  return f;
}

export function configVarsFor(id: ConfigFeatureId): ConfigVar[] {
  return CONFIG_VARS.filter((v) => v.feature === id);
}
