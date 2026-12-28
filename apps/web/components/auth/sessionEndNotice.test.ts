// The web sign-in page's words for why a browser was signed out (sessions plan, Phase 1).
import { describe, expect, test } from "bun:test";
import { SESSION_END_CODES, STAFF_SESSION_END_CODES } from "@firstline/shared/user";
import {
  SESSION_END_NOTICE_COOKIE,
  sessionEndCodeFromCookies,
  sessionEndNotice,
} from "./sessionEndNotice";
import { SESSION_END_NOTICE_COOKIE as SERVER_COOKIE } from "@/lib/sessions/endNotice";

describe("the sign-in page's notice", () => {
  test("a sentence for every code a session can end with", () => {
    for (const code of [...Object.values(SESSION_END_CODES), ...Object.values(STAFF_SESSION_END_CODES)]) {
      expect(sessionEndNotice(code)?.length).toBeGreaterThan(10);
    }
    expect(sessionEndNotice("SIGNED_OUT")).toBe("You signed out.");
    expect(sessionEndNotice("ENDED_BY_ADMIN")).toBe("An administrator signed you out. Sign in again to continue.");
  });

  test("anything else shows nothing (the code comes from the address bar)", () => {
    for (const junk of [null, undefined, "", "signed_out", "<b>x</b>", "toString", 1]) {
      expect(sessionEndNotice(junk)).toBeNull();
    }
  });

  test("reads the server's cookie by its name", () => {
    expect(SESSION_END_NOTICE_COOKIE).toBe(SERVER_COOKIE);
    expect(sessionEndCodeFromCookies(`a=1; ${SESSION_END_NOTICE_COOKIE}=ENDED_BY_ADMIN; b=2`)).toBe("ENDED_BY_ADMIN");
    expect(sessionEndCodeFromCookies("a=1")).toBeNull();
    expect(sessionEndCodeFromCookies(`${SESSION_END_NOTICE_COOKIE}=%E0%A4%A`)).toBeNull();
  });
});
