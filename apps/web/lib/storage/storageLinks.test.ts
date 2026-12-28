// apps/web/lib/storage/storageLinks.test.ts
//
// What storageService hands out for a stored file: always a file link this server answers
// (fileLinks.ts), never the storage service's own address. The client is real; nothing is
// sent over the network (making a link is local).

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { keyOfFileLink, readFileTicket, ticketOfLink } from "./fileLinks";

const NAMES = [
  "OBJECT_STORAGE_ENDPOINT",
  "OBJECT_STORAGE_BUCKET",
  "OBJECT_STORAGE_KEY",
  "OBJECT_STORAGE_SECRET",
  "NEXTAUTH_SECRET",
  "NEXTAUTH_URL",
] as const;
const STORAGE = "http://storage.example.internal:9100";
const KEY = "prod/telegram/photos/900000123/2026-12-24T08-00-00-000Z-made-up.jpg";

let saved: Record<string, string | undefined> = {};
let storage: import("./storage-service").StorageService;

beforeAll(async () => {
  saved = Object.fromEntries(NAMES.map((n) => [n, process.env[n]]));
  Object.assign(process.env, {
    OBJECT_STORAGE_ENDPOINT: STORAGE,
    OBJECT_STORAGE_BUCKET: "made-up-bucket",
    OBJECT_STORAGE_KEY: "made-up-key",
    OBJECT_STORAGE_SECRET: "made-up-secret",
    NEXTAUTH_SECRET: "made-up-test-secret",
    NEXTAUTH_URL: "https://emr.example.org",
  });
  const { StorageService } = await import("./storage-service");
  storage = new StorageService();
});

afterAll(() => {
  for (const n of NAMES) {
    if (saved[n] === undefined) delete process.env[n];
    else process.env[n] = saved[n];
  }
});

describe("links storageService hands out", () => {
  test("getSignedUrl is a file link at the server's own address, for that key and life", async () => {
    const before = Math.floor(Date.now() / 1000);
    const link = await storage.getSignedUrl(KEY, 7200);
    expect(link).toStartWith("https://emr.example.org/api/media/file/");
    expect(link).toEndWith("/2026-12-24T08-00-00-000Z-made-up.jpg");
    expect(link).not.toContain("storage.example.internal");
    expect(link).not.toContain("made-up-bucket");
    expect(link).not.toContain("X-Amz");
    const reading = readFileTicket(ticketOfLink(link)!);
    expect(reading.ok && reading.storageKey).toBe(KEY);
    expect(reading.ok && reading.expiresAt - before).toBeGreaterThanOrEqual(7200);
    expect(reading.ok && reading.expiresAt - before).toBeLessThanOrEqual(7201);
  });

  test("the address kept in stored message rows is the storage link without its signature", async () => {
    const address = await storage.storedMessageAddress(KEY);
    expect(address).toBe(`${STORAGE}/made-up-bucket/${KEY}`);
    // It is no link: no signature, no ticket, and the media route reads it as its key.
    expect(address).not.toContain("?");
    expect(keyOfFileLink(address)).toBeNull();
    const { resolveS3Key } = await import("./mediaProxy");
    expect(resolveS3Key(address, "made-up-bucket")).toBe(KEY);
  });
});
