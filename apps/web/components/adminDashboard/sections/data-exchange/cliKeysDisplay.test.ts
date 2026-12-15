import { describe, expect, test } from "bun:test";
import type { CliKeyView } from "@firstline/shared/cli";
import {
  CLI_DOCS_URL,
  draftToCreateRequest,
  emptyCliKeyDraft,
  expiryText,
  keyBadge,
  lastUsedLine,
  scopesText,
  SCOPE_LABELS,
  sortKeys,
} from "./cliKeysDisplay";
import { commandLineLabel, describeJob } from "./jobDisplay";

const NOW = new Date("2027-03-01T12:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

function key(over: Partial<CliKeyView> = {}): CliKeyView {
  return {
    id: "k1",
    name: "Backup host",
    userId: "u1",
    userName: "Amira Test",
    scopes: ["export"],
    state: "active",
    createdAt: "2027-01-01T00:00:00Z",
    createdByName: "Amira Test",
    pairExpiresAt: null,
    pairedAt: "2027-01-01T00:05:00Z",
    fingerprint: "SHA256:abc",
    lastUsedAt: null,
    lastUsedIp: null,
    lastCliVersion: null,
    expiresAt: new Date(NOW.getTime() + 60 * DAY).toISOString(),
    expiryNoticeStage: 0,
    revokedAt: null,
    revokedByName: null,
    ...over,
  };
}

describe("command-line keys panel words", () => {
  test("new key: Export ticked, 90 days (Q144, Q145)", () => {
    expect(emptyCliKeyDraft()).toEqual({ name: "", scopes: ["export"], days: 90 });
    // API clients decides who reads patient data: never ticked by default, and it says so.
    expect(emptyCliKeyDraft().scopes).not.toContain("api-clients");
    expect(SCOPE_LABELS["api-clients"].caution).toContain("who can read patient data");
    expect(scopesText(["api-clients", "export"])).toBe("Export, API clients");
  });

  test("the pairing code links to the keys page of the docs", () => {
    expect(CLI_DOCS_URL).toBe("https://docs.firstline.care/command-line/keys/");
  });

  test("the form's checks", () => {
    expect(draftToCreateRequest({ name: "  ", scopes: ["export"], days: 90 })).toMatchObject({ ok: false });
    expect(draftToCreateRequest({ name: "Backup host", scopes: [], days: 90 })).toMatchObject({ ok: false });
    expect(draftToCreateRequest({ name: "Backup host", scopes: ["export"], days: 7 })).toMatchObject({ ok: false });
    expect(draftToCreateRequest({ name: " Backup   host ", scopes: ["openemr", "export"], days: 365 })).toEqual({
      ok: true,
      body: { name: "Backup host", scopes: ["export", "openemr"], expiresInDays: 365 },
    });
  });

  test("badges: active, expiring inside the last week, expired, revoked, waiting, code expired", () => {
    expect(keyBadge(key(), NOW).label).toBe("Active");
    expect(keyBadge(key({ expiresAt: new Date(NOW.getTime() + 3 * DAY).toISOString() }), NOW)).toMatchObject({
      label: "Expires in 3 days",
      tone: "attention",
    });
    expect(keyBadge(key({ expiresAt: new Date(NOW.getTime() + 5 * 60 * 60 * 1000).toISOString() }), NOW).label).toBe(
      "Expires within 24 hours",
    );
    expect(keyBadge(key({ state: "expired" }), NOW)).toMatchObject({ label: "Expired", tone: "bad" });
    expect(keyBadge(key({ state: "revoked" }), NOW).label).toBe("Revoked");
    expect(keyBadge(key({ state: "waiting_for_pairing" }), NOW).label).toBe("Waiting for pairing");
    expect(keyBadge(key({ state: "code_expired" }), NOW).label).toBe("Code expired");
  });

  test("expiry line and last use (time, address, CLI version)", () => {
    expect(expiryText(key({ expiresAt: new Date(NOW.getTime() + 2 * DAY).toISOString() }), NOW)).toContain("(in 2 days)");
    expect(expiryText(key({ state: "expired" }), NOW)).not.toContain("Expired");
    expect(expiryText(key({ state: "revoked", revokedAt: null }), NOW)).toBe("—");
    expect(lastUsedLine(key(), (s) => s)).toBe("Never");
    expect(
      lastUsedLine(key({ lastUsedAt: "2027-02-28T02:15:00Z", lastUsedIp: "203.0.113.9", lastCliVersion: "0.1.0" }), () => "28 Feb"),
    ).toBe("28 Feb · from 203.0.113.9 · CLI 0.1.0");
    expect(scopesText(["openemr", "export"])).toBe("Export, OpenEMR");
  });

  test("live keys first, newest first", () => {
    const order = sortKeys([
      key({ id: "a", state: "revoked", createdAt: "2027-02-01T00:00:00Z" }),
      key({ id: "b", createdAt: "2027-01-01T00:00:00Z" }),
      key({ id: "c", state: "waiting_for_pairing", createdAt: "2027-01-15T00:00:00Z" }),
    ]).map((k) => k.id);
    expect(order).toEqual(["c", "b", "a"]);
  });
});

describe("Past runs: command-line runs (CD6, CD16)", () => {
  test("from the command line (key name)", () => {
    expect(commandLineLabel({ commandLine: { keyName: "Backup host" } })).toBe("from the command line (Backup host)");
    expect(commandLineLabel({ commandLine: { keyName: null } })).toBe("from the command line");
    expect(commandLineLabel({})).toBeNull();
  });

  test("a handed-over run waits for an admin", () => {
    const step = { live: false, stoppedError: null } as never;
    const base = { kind: "import_file" as const, status: "awaiting_confirmation" as const, needsStep: false, error: null };
    expect(describeJob(base, step).label).toBe("Ready to review");
    expect(describeJob({ ...base, handedOver: true }, step).label).toBe("Waiting for an admin");
  });
});
