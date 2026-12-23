// bun test spikes/patient-portal/002-telegram-signed-data
import { describe, expect, test } from "bun:test";
import {
  MAX_AGE_SECONDS,
  checkLoginUrlQuery,
  checkMiniAppInitData,
  signLoginUrl,
  signMiniApp,
} from "./telegramSigned";

// Obviously fake, short. A real token never goes in a repo.
const BOT = "12345:TEST";
const OTHER_BOT = "67890:TEST";
const now = 1_800_000_000;
const user = JSON.stringify({ id: 100200300, first_name: "Amira", language_code: "ar" });

describe("Mini App initData", () => {
  test("valid data from our bot is accepted", () => {
    const data = signMiniApp({ auth_date: String(now - 10), query_id: "q1", user }, BOT);
    expect(checkMiniAppInitData(data, BOT, now)).toEqual({ ok: true, telegramUserId: "100200300", authDate: now - 10 });
  });

  test("data with Telegram's extra `signature` field is accepted (the HMAC covers it)", () => {
    const data = signMiniApp({ auth_date: String(now), user, signature: "c2lnbmF0dXJl" }, BOT);
    expect(checkMiniAppInitData(data, BOT, now).ok).toBe(true);
  });

  test("someone else's bot can't sign for ours", () => {
    const data = signMiniApp({ auth_date: String(now), user }, OTHER_BOT);
    expect(checkMiniAppInitData(data, BOT, now)).toEqual({ ok: false, reason: "bad_hash" });
  });

  test("changing the user id breaks the signature", () => {
    const data = signMiniApp({ auth_date: String(now), user }, BOT).replace("100200300", "100200301");
    expect(checkMiniAppInitData(data, BOT, now)).toEqual({ ok: false, reason: "bad_hash" });
  });

  test("old data (replayed) is refused", () => {
    const data = signMiniApp({ auth_date: String(now - MAX_AGE_SECONDS - 1), user }, BOT);
    expect(checkMiniAppInitData(data, BOT, now)).toEqual({ ok: false, reason: "too_old" });
  });

  test("missing hash", () => {
    expect(checkMiniAppInitData(`auth_date=${now}`, BOT, now)).toEqual({ ok: false, reason: "no_hash" });
  });
});

describe("Login URL button", () => {
  test("valid query accepted", () => {
    const q = signLoginUrl({ id: "100200300", first_name: "Amira", auth_date: String(now) }, BOT);
    expect(checkLoginUrlQuery(q, BOT, now)).toEqual({ ok: true, telegramUserId: "100200300", authDate: now });
  });

  test("a Mini App signature is not a Login URL signature (different key)", () => {
    const q = signMiniApp({ id: "100200300", auth_date: String(now) }, BOT);
    expect(checkLoginUrlQuery(q, BOT, now)).toEqual({ ok: false, reason: "bad_hash" });
  });

  test("tampered first name breaks it", () => {
    const q = signLoginUrl({ id: "1", first_name: "A", auth_date: String(now) }, BOT).replace("first_name=A", "first_name=B");
    expect(checkLoginUrlQuery(q, BOT, now).ok).toBe(false);
  });
});
