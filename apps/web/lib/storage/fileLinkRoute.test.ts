// apps/web/lib/storage/fileLinkRoute.test.ts
//
// GET/HEAD /api/media/file/<ticket>/<name> (fileLinkRoute.ts): the ticket is the only
// permission; altered or expired tickets answer 403 before storage is asked anything.

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { createFileLinkRoute } from "./fileLinkRoute";
import { fileLink, signFileTicket, ticketOfLink } from "./fileLinks";
import type { StoredObjectReader } from "./fileStream";
import { bytes, pad } from "@/lib/testing/fileBytes";

const KEY = "prod/patient-photos/11111111-1111-4111-8111-111111111111/xray.jpg";
const NOW = Date.UTC(2026, 11, 24, 9, 0, 0);
const JPEG = pad(bytes("ff d8 ff e0 00 10", "'JFIF'", "00"), 400);

let saved: string | undefined;
beforeAll(() => {
  saved = process.env.NEXTAUTH_SECRET;
  process.env.NEXTAUTH_SECRET = "made-up-test-secret";
});
afterAll(() => {
  if (saved === undefined) delete process.env.NEXTAUTH_SECRET;
  else process.env.NEXTAUTH_SECRET = saved;
});

function route(file: Uint8Array | null = JPEG) {
  const asked: string[] = [];
  const reader: StoredObjectReader = {
    objectExists: async (key) => {
      asked.push(`head ${key}`);
      return file && key === KEY ? { exists: true, size: file.length, contentType: "image/jpeg" } : { exists: false, size: 0 };
    },
    getObjectStart: async () => (file ? file.subarray(0, 64) : null),
    getObjectStream: async (key, range) => {
      asked.push(`read ${key}${range ? ` ${range.start}-${range.end}` : ""}`);
      if (!file || key !== KEY) return null;
      const part = range ? file.subarray(range.start, range.end + 1) : file;
      return { body: new Response(part.slice()).body!, contentType: "image/jpeg", contentLength: part.length };
    },
  };
  return { asked, route: createFileLinkRoute({ ...reader, now: () => NOW }) };
}

const ticketFor = (key: string, seconds: number) => ticketOfLink(fileLink(key, seconds, { nowMs: NOW, base: "" }))!;
const request = (method = "GET", headers: Record<string, string> = {}) =>
  new Request("http://localhost/api/media/file/t/xray.jpg", { method, headers });

describe("GET /api/media/file/<ticket>/<name>", () => {
  test("a valid ticket opens its file with no session at all", async () => {
    const { route: r } = route();
    const res = await r.GET(request(), ticketFor(KEY, 3600));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("content-disposition")).toStartWith("inline;");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("accept-ranges")).toBe("bytes");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
  });

  test("a client may keep the answer no longer than the ticket lives, an hour at most", async () => {
    const { route: r } = route();
    expect((await r.GET(request(), ticketFor(KEY, 120))).headers.get("cache-control")).toBe("private, max-age=120");
    expect((await r.GET(request(), ticketFor(KEY, 86400))).headers.get("cache-control")).toBe("private, max-age=3600");
  });

  test("a range: 206 with those bytes", async () => {
    const { route: r, asked } = route();
    const res = await r.GET(request("GET", { Range: "bytes=100-199" }), ticketFor(KEY, 3600));
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe(`bytes 100-199/${JPEG.length}`);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG.subarray(100, 200));
    expect(asked).toContain(`read ${KEY} 100-199`);
  });

  test("an expired ticket: 403, storage not asked", async () => {
    const { route: r, asked } = route();
    const expired = signFileTicket(KEY, NOW / 1000 - 1);
    const res = await r.GET(request(), expired);
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain("expired");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(asked).toEqual([]);
  });

  test("an altered ticket or another server's: 403, storage not asked", async () => {
    const { route: r, asked } = route();
    const good = ticketFor(KEY, 3600);
    const [exp, , sig] = good.split(".");
    const otherKey = Buffer.from(KEY.replace("xray", "other")).toString("base64url");
    const otherServer = signFileTicket(KEY, NOW / 1000 + 3600, { NEXTAUTH_SECRET: "another-made-up-secret" });
    for (const ticket of [`${exp}.${otherKey}.${sig}`, otherServer, "junk", ""]) {
      const res = await r.GET(request(), ticket);
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain("not valid");
    }
    expect(asked).toEqual([]);
  });

  test("HEAD answers like GET without a body, refusals included", async () => {
    const { route: r } = route();
    const head = await r.HEAD(request("HEAD"), ticketFor(KEY, 3600));
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe(String(JPEG.length));
    expect(await head.text()).toBe("");
    const refused = await r.HEAD(request("HEAD"), "junk");
    expect(refused.status).toBe(403);
    expect(await refused.text()).toBe("");
  });

  test("a valid ticket for a file that is gone: 404", async () => {
    const { route: r } = route(null);
    expect((await r.GET(request(), ticketFor(KEY, 3600))).status).toBe(404);
    expect((await r.HEAD(request("HEAD"), ticketFor(KEY, 3600))).status).toBe(404);
  });
});
