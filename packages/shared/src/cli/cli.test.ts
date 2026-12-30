import { describe, expect, test } from "bun:test";
import {
  CLI_SCOPES,
  DEFAULT_NEW_KEY_SCOPES,
  EXIT_CODE_MEANINGS,
  ExitCode,
  PAIR_CODE,
  contractMajor,
  contractsMatch,
  CLI_CONTRACT,
  daysLeft,
  expiryNoticeDue,
  expiryStageAt,
  isCliBearer,
  normalizePairCode,
  scopeAllows,
} from "./index";

const DAY = 24 * 60 * 60 * 1000;
const now = new Date("2027-03-01T12:00:00Z");
const at = (ms: number) => new Date(now.getTime() + ms);

describe("scopes", () => {
  test("any needs at least one real scope", () => {
    expect(scopeAllows(["export"], "any")).toBe(true);
    expect(scopeAllows([], "any")).toBe(false);
    expect(scopeAllows(["admin"], "any")).toBe(false);
  });
  test("a named scope must be held", () => {
    expect(scopeAllows(["export"], "import")).toBe(false);
    expect(scopeAllows(["export", "import"], "import")).toBe(true);
    expect(CLI_SCOPES).toEqual(["export", "import", "openemr", "api-clients", "notices:send"]);
    // API clients decides who reads patient data: never ticked for a new key (Kyle, 2026-12-15).
    expect(DEFAULT_NEW_KEY_SCOPES).toEqual(["export"]);
    expect(scopeAllows(["export", "import", "openemr"], "api-clients")).toBe(false);
  });
  test("only flc_ bearers count as CLI tokens", () => {
    expect(isCliBearer("Bearer flc_abc")).toBe(true);
    expect(isCliBearer("bearer   flc_abc")).toBe(true);
    expect(isCliBearer("Bearer eyJhbGciOi")).toBe(false);
    expect(isCliBearer("flc_abc")).toBe(false);
    expect(isCliBearer(null)).toBe(false);
  });
});

describe("pairing code", () => {
  test("alphabet is 32 characters, secret about 50 bits", () => {
    expect(new Set(PAIR_CODE.alphabet).size).toBe(32);
    expect(PAIR_CODE.secretLength * Math.log2(PAIR_CODE.alphabet.length)).toBe(50);
  });
  test("reads typed codes with dashes, lower case and look-alikes", () => {
    expect(normalizePairCode("k7qm-2xrd5-pahn4")).toEqual({ handle: "K7QM", secret: "2XRD5PAHN4" });
    expect(normalizePairCode("K7QM 2XRDS PAHN4")?.secret).toBe("2XRDSPAHN4");
    expect(normalizePairCode("O1IL-00000-00000")).toEqual({ handle: "0111", secret: "0000000000" });
  });
  test("refuses wrong lengths and letters outside the alphabet", () => {
    expect(normalizePairCode("K7QM-2XRD5")).toBeNull();
    expect(normalizePairCode("K7QM-2XRD5-PAHNU")).toBeNull();
  });
});

describe("expiry stages (CD15)", () => {
  test("7 days, 3 days, 24 hours, expired", () => {
    expect(expiryStageAt(at(8 * DAY), now)).toBe(0);
    expect(expiryStageAt(at(7 * DAY), now)).toBe(1);
    expect(expiryStageAt(at(3 * DAY + 1), now)).toBe(1);
    expect(expiryStageAt(at(3 * DAY), now)).toBe(2);
    expect(expiryStageAt(at(DAY), now)).toBe(3);
    expect(expiryStageAt(at(1), now)).toBe(3);
    expect(expiryStageAt(at(0), now)).toBe(4);
    expect(expiryStageAt(at(-DAY), now)).toBe(4);
    expect(expiryStageAt("not a date", now)).toBe(0);
  });
  test("a notice is due once per stage, only the newest after a gap", () => {
    expect(expiryNoticeDue(at(6 * DAY), 0, now)).toBe(1);
    expect(expiryNoticeDue(at(6 * DAY), 1, now)).toBeNull();
    expect(expiryNoticeDue(at(2 * DAY), 0, now)).toBe(2);
    expect(expiryNoticeDue(at(-1), 1, now)).toBe(4);
    expect(expiryNoticeDue(at(-1), 4, now)).toBeNull();
  });
  test("days left round up", () => {
    expect(daysLeft(at(2 * DAY + 1), now)).toBe(3);
    expect(daysLeft(at(-1), now)).toBe(0);
  });
});

describe("exit codes and contract", () => {
  test("every code has a meaning", () => {
    for (const code of Object.values(ExitCode)) expect(EXIT_CODE_MEANINGS[code]).toBeTruthy();
    expect(Object.keys(EXIT_CODE_MEANINGS).length).toBe(Object.keys(ExitCode).length);
  });
  test("majors must match", () => {
    expect(contractMajor(CLI_CONTRACT)).toBe(1);
    expect(contractsMatch("1.0", "1.4")).toBe(true);
    expect(contractsMatch("1.0", "2.0")).toBe(false);
    expect(contractsMatch("x", "1.0")).toBe(false);
  });
});
