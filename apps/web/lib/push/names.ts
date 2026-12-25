// apps/web/lib/push/names.ts
// Fixed names of the push services. No imports, so client components (the admin push
// monitor page) can use it too.

/** The notifications server (Telegram bots, and the old push routes until plan Phase 4). */
export const NOTIFICATIONS_SERVER_DEFAULT_URL = "http://notifications-server:8080";

/** Gorush, used by the notifications server's old push path. */
export const GORUSH_DEFAULT_URL = "http://gorush:8088";
