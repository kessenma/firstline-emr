import { describe, expect, test } from "bun:test";
import { createMediaRoute, type MediaRouteDeps } from "./mediaRoute";
import type { MediaViewer } from "./mediaAccess";
import { CLINICIAN } from "@firstline/shared/user";
import { FILE_CONTENT_SECURITY_POLICY, PDF_CONTENT_SECURITY_POLICY } from "./fileResponse";
import { fileLink, ticketOfLink } from "./fileLinks";
import { bytes } from "@/lib/testing/fileBytes";

const ALLOWED_KEY = "prod/patient-media/11111111-1111-4111-8111-111111111111/scan.pdf";
const MISSING_KEY = "prod/patient-media/11111111-1111-4111-8111-111111111111/gone.pdf";
const viewer: MediaViewer = { userId: "u1", accountType: CLINICIAN };
const PDF_TEXT = "%PDF-1.4 made-up";
const PDF_BYTES = new TextEncoder().encode(PDF_TEXT);

function deps(over: Partial<MediaRouteDeps> = {}): MediaRouteDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    getViewer: async (req) => (req.headers.get("x-test-user") ? viewer : null),
    canView: async (_v, key) => key === ALLOWED_KEY || key === MISSING_KEY,
    bucket: "fl",
    ensureThumbnail: async (key) => {
      calls.push(`thumb:${key}`);
      return "ready";
    },
    thumbKeyFor: (key) => `prod/thumbs/${key.slice(5)}.webp`,
    getSignedUrl: async (key) => {
      calls.push(`sign:${key}`);
      return `https://storage.example.org/fl/${key}?sig=1`;
    },
    getObjectStream: async (key) => {
      calls.push(`stream:${key}`);
      if (key !== ALLOWED_KEY) return null;
      return {
        body: new Response(PDF_TEXT).body!,
        contentType: "application/pdf",
        contentLength: 16,
      };
    },
    objectExists: async (key) =>
      key === ALLOWED_KEY
        ? { exists: true, size: 16, contentType: "application/pdf" }
        : { exists: false, size: 0 },
    getObjectStart: async (key) => {
      calls.push(`start:${key}`);
      return key === ALLOWED_KEY ? PDF_BYTES : null;
    },
    ...over,
  };
}

const url = (filePath: string, extra = "") =>
  `http://localhost/api/media/get-signed-url?filePath=${encodeURIComponent(filePath)}${extra}`;
const req = (u: string, method = "GET", signedIn = true) =>
  new Request(u, { method, headers: signedIn ? { "x-test-user": "1" } : {} });

describe("GET /api/media/get-signed-url", () => {
  test("401 without a session, before anything else", async () => {
    const d = deps();
    const res = await createMediaRoute(d).GET(req(url(ALLOWED_KEY, "&proxy=true"), "GET", false));
    expect(res.status).toBe(401);
    expect(d.calls).toEqual([]);
  });

  test("400 without filePath", async () => {
    const res = await createMediaRoute(deps()).GET(req("http://localhost/api/media/get-signed-url"));
    expect(res.status).toBe(400);
  });

  test("404 for a file the viewer may not see, in every mode, touching no storage", async () => {
    const d = deps();
    const route = createMediaRoute(d);
    const other = "prod/patient-media/22222222-2222-4222-8222-222222222222/x.pdf";
    for (const extra of ["", "&proxy=true", "&variant=thumb"]) {
      const res = await route.GET(req(url(other, extra)));
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ error: "File not found" });
    }
    expect((await route.HEAD(req(url(other, "&proxy=true"), "HEAD"))).status).toBe(404);
    expect(d.calls).toEqual([]);
  });

  test("a refused file and a missing file look the same", async () => {
    const route = createMediaRoute(deps());
    const refused = await route.GET(req(url("prod/backups/x.json", "&proxy=true")));
    const missing = await route.GET(req(url(MISSING_KEY, "&proxy=true")));
    expect(refused.status).toBe(404);
    expect(missing.status).toBe(404);
    expect(await refused.text()).toBe(await missing.text());
  });

  test("allowed: signed URL, thumbnail, proxied stream and HEAD", async () => {
    const d = deps();
    const route = createMediaRoute(d);

    const signed = await route.GET(req(url(ALLOWED_KEY)));
    expect(signed.status).toBe(200);
    expect((await signed.json()).signedUrl).toContain(ALLOWED_KEY);

    const thumb = await route.GET(req(url(ALLOWED_KEY, "&variant=thumb")));
    expect(await thumb.json()).toMatchObject({ thumbStatus: "ready" });

    const proxied = await route.GET(req(url(ALLOWED_KEY, "&proxy=true")));
    expect(proxied.status).toBe(200);
    expect(proxied.headers.get("content-type")).toBe("application/pdf");
    expect(proxied.headers.get("content-disposition")).toStartWith("inline;");
    expect(proxied.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(proxied.headers.get("x-content-type-options")).toBe("nosniff");
    expect(proxied.headers.get("content-security-policy")).toBe(PDF_CONTENT_SECURITY_POLICY);
    expect(proxied.headers.get("content-length")).toBe("16");
    expect(await proxied.text()).toBe(PDF_TEXT);

    const head = await route.HEAD(req(url(ALLOWED_KEY, "&proxy=true"), "HEAD"));
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe("16");
    // HEAD describes the file exactly as GET does.
    for (const name of ["content-type", "content-disposition", "content-security-policy", "x-content-type-options", "cache-control"]) {
      expect(head.headers.get(name)).toBe(proxied.headers.get(name));
    }
  });

  test("the streamed type comes from the file's content, not from what was stored with it", async () => {
    const page = "<!doctype html><script>alert(1)</script>";
    const stored = (body: Uint8Array, contentType: string | undefined): Partial<MediaRouteDeps> => ({
      getObjectStream: async () => ({ body: new Response(body).body!, contentType, contentLength: body.length }),
      objectExists: async () => ({ exists: true, size: body.length, contentType }),
      getObjectStart: async () => body,
    });

    // A web page, whatever type its uploader stated: a download, never a page.
    for (const contentType of ["text/html", "image/png", "application/pdf", "image/svg+xml", undefined]) {
      const route = createMediaRoute(deps(stored(new TextEncoder().encode(page), contentType)));
      for (const res of [
        await route.GET(req(url(ALLOWED_KEY, "&proxy=true"))),
        await route.HEAD(req(url(ALLOWED_KEY, "&proxy=true"), "HEAD")),
      ]) {
        expect(res.status).toBe(200);
        expect(res.headers.get("content-type")).toBe("application/octet-stream");
        expect(res.headers.get("content-disposition")).toStartWith("attachment;");
        expect(res.headers.get("x-content-type-options")).toBe("nosniff");
        expect(res.headers.get("content-security-policy")).toBe(FILE_CONTENT_SECURITY_POLICY);
      }
    }

    // A PNG stored as a JPEG goes out as a PNG, shown in place.
    const png = bytes("89", "'PNG'", "0d 0a 1a 0a 00 00 00 0d", "'IHDR'");
    const picture = await createMediaRoute(deps(stored(png, "image/jpeg"))).GET(req(url(ALLOWED_KEY, "&proxy=true")));
    expect(picture.headers.get("content-type")).toBe("image/png");
    expect(picture.headers.get("content-disposition")).toStartWith("inline;");
    expect(picture.headers.get("content-security-policy")).toBe(FILE_CONTENT_SECURITY_POLICY);
    expect(new Uint8Array(await picture.arrayBuffer())).toEqual(png);
  });

  test("HEAD still answers when the file's first bytes can't be read", async () => {
    const route = createMediaRoute(
      deps({
        getObjectStart: async () => {
          throw new Error("storage is away");
        },
      }),
    );
    const head = await route.HEAD(req(url(ALLOWED_KEY, "&proxy=true"), "HEAD"));
    expect(head.status).toBe(200);
    expect(head.headers.get("content-type")).toBe("application/octet-stream");
  });

  test("a full signed storage URL is checked by its key", async () => {
    const d = deps();
    const res = await createMediaRoute(d).GET(
      req(url(`http://127.0.0.1:9310/fl/${ALLOWED_KEY}?X-Amz-Signature=abc`, "&proxy=true")),
    );
    expect(res.status).toBe(200);
    expect(d.calls).toEqual([`stream:${ALLOWED_KEY}`]);
  });

  test("HEAD: 401 signed out, 404 when allowed but missing", async () => {
    const route = createMediaRoute(deps());
    expect((await route.HEAD(req(url(ALLOWED_KEY), "HEAD", false))).status).toBe(401);
    expect((await route.HEAD(req(url(MISSING_KEY), "HEAD"))).status).toBe(404);
  });

  test("a file link of this server is checked by the key it names, expired or not", async () => {
    const saved = process.env.NEXTAUTH_SECRET;
    process.env.NEXTAUTH_SECRET = "made-up-test-secret";
    try {
      const d = deps();
      const old = fileLink(ALLOWED_KEY, 60, { base: "https://emr.example.org", nowMs: Date.now() - 86400_000 });
      const res = await createMediaRoute(d).GET(req(url(old, "&proxy=true")));
      expect(res.status).toBe(200);
      expect(d.calls).toEqual([`stream:${ALLOWED_KEY}`]);
      // One whose signature doesn't hold names nothing: the same 404 as a refused file.
      const ticket = ticketOfLink(old)!;
      const forged = old.replace(ticket, `${ticket.slice(0, -1)}${ticket.endsWith("A") ? "B" : "A"}`);
      const refused = await createMediaRoute(deps()).GET(req(url(forged, "&proxy=true")));
      expect(refused.status).toBe(404);
    } finally {
      if (saved === undefined) delete process.env.NEXTAUTH_SECRET;
      else process.env.NEXTAUTH_SECRET = saved;
    }
  });

  test("proxy mode answers a byte range with 206", async () => {
    const d = deps({
      getObjectStream: async (key, range) => {
        d.calls.push(`stream:${key}:${range ? `${range.start}-${range.end}` : "all"}`);
        const part = range ? PDF_BYTES.subarray(range.start, range.end + 1) : PDF_BYTES;
        return { body: new Response(part.slice()).body!, contentType: "application/pdf", contentLength: part.length };
      },
    });
    const res = await createMediaRoute(d).GET(
      new Request(url(ALLOWED_KEY, "&proxy=true"), { headers: { "x-test-user": "1", Range: "bytes=5-7" } }),
    );
    expect(res.status).toBe(206);
    expect(res.headers.get("content-range")).toBe("bytes 5-7/16");
    expect(await res.text()).toBe(PDF_TEXT.slice(5, 8));
    expect(d.calls).toContain(`stream:${ALLOWED_KEY}:5-7`);
  });
});
