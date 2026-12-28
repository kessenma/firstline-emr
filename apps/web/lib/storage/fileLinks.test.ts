// apps/web/lib/storage/fileLinks.test.ts
//
// File links (fileLinks.ts): a ticket names one storage key and its expiry, signed with a
// key derived from the server's sign-in secret. Secrets and tickets here are made up or
// computed while the test runs.

import { describe, expect, test } from "bun:test";
import {
  FILE_LINK_MAX_SECONDS,
  FILE_LINK_PATH,
  fileLink,
  fileLinkBase,
  keyOfFileLink,
  readFileTicket,
  signFileTicket,
  ticketOfLink,
} from "./fileLinks";

const ENV = { NEXTAUTH_SECRET: "made-up-test-secret", NEXTAUTH_URL: "https://emr.example.org" };
const OTHER = { NEXTAUTH_SECRET: "another-made-up-secret", NEXTAUTH_URL: "https://emr.example.org" };
const KEY = "prod/telegram/audio/900000123/2026-12-24T08-00-00-000Z-note.m4a";
const NOW = Date.UTC(2026, 11, 24, 9, 0, 0);
const inAnHour = NOW / 1000 + 3600;

/** The ticket with one character of its part `index` changed. */
function altered(ticket: string, index: number): string {
  const parts = ticket.split(".");
  const part = parts[index];
  const last = part[part.length - 1];
  const [one, two] = index === 0 ? ["a", "b"] : ["A", "B"];
  parts[index] = part.slice(0, -1) + (last === one ? two : one);
  return parts.join(".");
}

describe("tickets", () => {
  test("a ticket reads back as its key and expiry", () => {
    const ticket = signFileTicket(KEY, inAnHour, ENV);
    expect(readFileTicket(ticket, NOW, ENV)).toEqual({ ok: true, storageKey: KEY, expiresAt: inAnHour });
    expect(ticket).toMatch(/^[0-9a-z]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  });

  test("keys with any characters survive the trip", () => {
    for (const key of ["prod/patient-media/a b/ü-scan.pdf", "dev/x/../y.jpg", "prod/thumbs/k.jpg.webp"]) {
      const reading = readFileTicket(signFileTicket(key, inAnHour, ENV), NOW, ENV);
      expect(reading.ok && reading.storageKey).toBe(key);
    }
  });

  test("an altered expiry, key or signature is refused", () => {
    const ticket = signFileTicket(KEY, inAnHour, ENV);
    for (const index of [0, 1, 2]) {
      expect(readFileTicket(altered(ticket, index), NOW, ENV)).toEqual({ ok: false, reason: "altered" });
    }
    // Another file's key put into this ticket.
    const [exp, , sig] = ticket.split(".");
    const other = Buffer.from("prod/patient-media/x/other.pdf").toString("base64url");
    expect(readFileTicket(`${exp}.${other}.${sig}`, NOW, ENV)).toEqual({ ok: false, reason: "altered" });
  });

  test("a later expiry can't be written in", () => {
    const ticket = signFileTicket(KEY, inAnHour, ENV);
    const [, key, sig] = ticket.split(".");
    const later = Math.floor(inAnHour + 86400).toString(36);
    expect(readFileTicket(`${later}.${key}.${sig}`, NOW, ENV)).toEqual({ ok: false, reason: "altered" });
  });

  test("an expired ticket is refused as expired", () => {
    const ticket = signFileTicket(KEY, inAnHour, ENV);
    expect(readFileTicket(ticket, inAnHour * 1000, ENV)).toEqual({ ok: false, reason: "expired" });
    expect(readFileTicket(ticket, inAnHour * 1000 - 1, ENV).ok).toBe(true);
  });

  test("a ticket made with another server's secret is refused", () => {
    expect(readFileTicket(signFileTicket(KEY, inAnHour, OTHER), NOW, ENV)).toEqual({ ok: false, reason: "altered" });
  });

  test("junk is refused as malformed", () => {
    for (const junk of ["", "abc", "a.b", "a.b.c.d", "ZZ.abc.def", "1.ab%cd.ef", "1..ef"]) {
      expect(readFileTicket(junk, NOW, ENV)).toEqual({ ok: false, reason: "malformed" });
    }
  });

  test("without a server secret nothing is signed and nothing is accepted", () => {
    const ticket = signFileTicket(KEY, inAnHour, ENV);
    expect(() => signFileTicket(KEY, inAnHour, {})).toThrow();
    expect(readFileTicket(ticket, NOW, {})).toEqual({ ok: false, reason: "altered" });
  });

  test("JWT_SECRET is used when NEXTAUTH_SECRET is not set", () => {
    const jwtOnly = { JWT_SECRET: "made-up-jwt-secret" };
    expect(readFileTicket(signFileTicket(KEY, inAnHour, jwtOnly), NOW, jwtOnly).ok).toBe(true);
  });
});

describe("links", () => {
  test("a link is the server's address, the route, the ticket and the file name", () => {
    const link = fileLink(KEY, 3600, { nowMs: NOW, env: ENV });
    const url = new URL(link);
    expect(url.origin).toBe("https://emr.example.org");
    expect(url.pathname.startsWith(`${FILE_LINK_PATH}/`)).toBe(true);
    expect(url.pathname.endsWith("/2026-12-24T08-00-00-000Z-note.m4a")).toBe(true);
    expect(url.search).toBe("");
    const reading = readFileTicket(ticketOfLink(link)!, NOW, ENV);
    expect(reading).toEqual({ ok: true, storageKey: KEY, expiresAt: inAnHour });
  });

  test("the link never names the storage service", () => {
    const env = { ...ENV, OBJECT_STORAGE_ENDPOINT: "https://storage.example.org", OBJECT_STORAGE_BUCKET: "fl" };
    expect(fileLink(KEY, 3600, { env })).not.toContain("storage.example.org");
  });

  test("a life is kept between one second and seven days", () => {
    const long = readFileTicket(ticketOfLink(fileLink(KEY, 10 * FILE_LINK_MAX_SECONDS, { nowMs: NOW, env: ENV }))!, NOW, ENV);
    expect(long.ok && long.expiresAt).toBe(NOW / 1000 + FILE_LINK_MAX_SECONDS);
    const short = readFileTicket(ticketOfLink(fileLink(KEY, 0, { nowMs: NOW, env: ENV }))!, NOW, ENV);
    expect(short.ok && short.expiresAt).toBe(NOW / 1000 + 1);
  });

  test("the address comes from NEXTAUTH_URL, else PUBLIC_URL, else the link is a path", () => {
    expect(fileLinkBase({ NEXTAUTH_URL: "https://emr.example.org/" })).toBe("https://emr.example.org");
    expect(fileLinkBase({ PUBLIC_URL: "http://localhost:3000" })).toBe("http://localhost:3000");
    expect(fileLinkBase({ NEXTAUTH_URL: "not an address" })).toBe("");
    expect(fileLink(KEY, 60, { env: { NEXTAUTH_SECRET: "made-up-test-secret" } })).toStartWith(`${FILE_LINK_PATH}/`);
  });

  test("a link names its key even after it expired; other addresses name nothing", () => {
    const old = fileLink(KEY, 60, { nowMs: NOW - 86400_000, env: ENV });
    expect(keyOfFileLink(old, ENV)).toBe(KEY);
    expect(keyOfFileLink(new URL(old).pathname, ENV)).toBe(KEY);
    expect(keyOfFileLink(old, OTHER)).toBeNull();
    expect(keyOfFileLink(`https://storage.example.org/fl/${KEY}?X-Amz-Signature=x`, ENV)).toBeNull();
    expect(keyOfFileLink(KEY, ENV)).toBeNull();
    expect(keyOfFileLink("https://emr.example.org/api/media/file/", ENV)).toBeNull();
  });
});
