// Spike 002: can the portal trust "this is Telegram user X" without sending a link?
// Throwaway. Two signed hand-offs Telegram offers, checked with the bot token only:
//
//   - Mini App (portal opened inside Telegram from a web_app button): Telegram.WebApp.initData,
//     HMAC-SHA256 with key = HMAC_SHA256(key "WebAppData", bot token).
//   - Login URL button (portal opened in the browser from a login_url button): query string,
//     HMAC-SHA256 with key = SHA256(bot token). Needs the domain linked to the bot in BotFather.
//
// Rules from core.telegram.org/bots/webapps ("Validating data received via the Mini App") and
// core.telegram.org/bots/api#loginurl, read 2026-12-21.
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const MAX_AGE_SECONDS = 5 * 60;

// Every field except `hash`. Telegram now also sends `signature` (Ed25519, for third parties);
// the HMAC covers it too. Leaving it out (as the third-party check does) fails on real data:
// the spike's first version did that and a library-signed sample caught it.
function dataCheckString(params: URLSearchParams): string {
  return [...params.entries()]
    .filter(([k]) => k !== "hash")
    .map(([k, v]) => `${k}=${v}`)
    .sort()
    .join("\n");
}

function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === 32 && x.length === y.length && timingSafeEqual(x, y);
}

export type Checked =
  | { ok: true; telegramUserId: string; authDate: number }
  | { ok: false; reason: "no_hash" | "bad_hash" | "too_old" | "no_user" };

function finish(params: URLSearchParams, expected: string, userId: string | null, now: number): Checked {
  const got = params.get("hash");
  if (!got) return { ok: false, reason: "no_hash" };
  if (!sameHex(got, expected)) return { ok: false, reason: "bad_hash" };
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || now - authDate > MAX_AGE_SECONDS) return { ok: false, reason: "too_old" };
  if (!userId) return { ok: false, reason: "no_user" };
  return { ok: true, telegramUserId: userId, authDate };
}

/** Mini App: `initData` exactly as the page got it from Telegram.WebApp.initData. */
export function checkMiniAppInitData(initData: string, botToken: string, now = Date.now() / 1000): Checked {
  const params = new URLSearchParams(initData);
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(dataCheckString(params)).digest("hex");
  let userId: string | null = null;
  try {
    userId = String(JSON.parse(params.get("user") ?? "null")?.id ?? "") || null;
  } catch {
    userId = null;
  }
  return finish(params, expected, userId, now);
}

/** Login URL button / legacy widget: the query string Telegram appended to our URL. */
export function checkLoginUrlQuery(query: string, botToken: string, now = Date.now() / 1000): Checked {
  const params = new URLSearchParams(query);
  const secret = createHash("sha256").update(botToken).digest();
  const expected = createHmac("sha256", secret).update(dataCheckString(params)).digest("hex");
  return finish(params, expected, params.get("id"), now);
}

// ---- test helpers: sign like Telegram does, so the tests need no real bot ----

export function signMiniApp(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  const secret = createHmac("sha256", "WebAppData").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString(params)).digest("hex"));
  return params.toString();
}

export function signLoginUrl(fields: Record<string, string>, botToken: string): string {
  const params = new URLSearchParams(fields);
  const secret = createHash("sha256").update(botToken).digest();
  params.set("hash", createHmac("sha256", secret).update(dataCheckString(params)).digest("hex"));
  return params.toString();
}
