// apps/web/lib/telegramBots.ts
// Where the web app finds the telegram-bots container (apps/telegram-bots): its /health, for
// the admin dashboard and the setup checks. Only this file reads TELEGRAM_BOTS_URL
// (lib/push/guard.test.ts).

/** The container's address in the compose files. */
export const TELEGRAM_BOTS_DEFAULT_URL = "http://telegram-bots:8080";

export function telegramBotsUrl(): string {
  return (process.env.TELEGRAM_BOTS_URL?.trim() || TELEGRAM_BOTS_DEFAULT_URL).replace(/\/+$/, "");
}

/** GET /health on the telegram-bots container. Throws when it can't be reached. */
export function fetchTelegramBotsHealth(init: RequestInit = {}): Promise<Response> {
  return fetch(`${telegramBotsUrl()}/health`, init);
}

/** True when the telegram-bots container answers its health check in time. */
export async function telegramBotsUp(timeoutMs = 3000): Promise<boolean> {
  try {
    const res = await fetchTelegramBotsHealth({ cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
    return res.ok;
  } catch {
    return false;
  }
}
