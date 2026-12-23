// apps/web/lib/storage/fileResponse.test.ts
import { describe, expect, test } from "bun:test";
import {
  FILE_CONTENT_SECURITY_POLICY,
  PDF_CONTENT_SECURITY_POLICY,
  contentDisposition,
  readStreamStart,
  storedFileHeaders,
  storedFileResponse,
} from "./fileResponse";
import { bytes, iso } from "@/lib/testing/fileBytes";

const PAGE = bytes("'<!doctype html><html><script>alert(1)</script></html>'");
const JPEG = bytes("ff d8 ff e0 00 10", "'JFIF'");
const PDF = bytes("'%PDF-1.4'", "0a");

const uploaded = (start: Uint8Array | null, storedType: string | undefined, fileName: string) =>
  storedFileHeaders({
    fileName,
    file: { uploaded: { start, storedType } },
    cacheControl: "private, max-age=3600",
  });

describe("contentDisposition", () => {
  test("a plain-ASCII name and the full name", () => {
    const h = contentDisposition("inline", 'dev/p1/Résumé "x".pdf');
    expect(h.startsWith("inline;")).toBe(true);
    expect(h).toContain('filename="R_sum_ _x_.pdf"');
    expect(h).toContain("filename*=UTF-8''R%C3%A9sum%C3%A9%20%22x%22.pdf");
  });

  test("a download", () => {
    expect(contentDisposition("attachment", "a.bin")).toBe(`attachment; filename="a.bin"; filename*=UTF-8''a.bin`);
  });
});

describe("the headers of a stored file", () => {
  test("a picture: its own type, shown in place, sandboxed", () => {
    const h = uploaded(JPEG, "image/jpeg", "photo.jpg");
    expect(h["Content-Type"]).toBe("image/jpeg");
    expect(h["Content-Disposition"]).toStartWith("inline;");
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Security-Policy"]).toBe(FILE_CONTENT_SECURITY_POLICY);
    expect(h["Cache-Control"]).toBe("private, max-age=3600");
  });

  test("a web page stored as a web page or as a picture: a download", () => {
    for (const [storedType, name] of [["text/html", "page.html"], ["image/png", "page.png"]]) {
      const h = uploaded(PAGE, storedType, name);
      expect(h["Content-Type"]).toBe("application/octet-stream");
      expect(h["Content-Disposition"]).toStartWith("attachment;");
      expect(h["X-Content-Type-Options"]).toBe("nosniff");
      expect(h["Content-Security-Policy"]).toBe(FILE_CONTENT_SECURITY_POLICY);
    }
  });

  test("a PDF: shown in place, the policy without the sandbox", () => {
    const h = uploaded(PDF, "application/pdf", "scan.pdf");
    expect(h["Content-Type"]).toBe("application/pdf");
    expect(h["Content-Disposition"]).toStartWith("inline;");
    expect(h["Content-Security-Policy"]).toBe(PDF_CONTENT_SECURITY_POLICY);
  });

  test("a voice note", () => {
    const h = uploaded(iso("M4A "), "audio/mp4", "audio_1.m4a");
    expect(h["Content-Type"]).toBe("audio/mp4");
    expect(h["Content-Disposition"]).toStartWith("inline;");
  });

  test("both policies load nothing, run no script and keep other sites from framing the file", () => {
    for (const policy of [FILE_CONTENT_SECURITY_POLICY, PDF_CONTENT_SECURITY_POLICY]) {
      const words = policy.split(";").map((w) => w.trim());
      expect(words).toContain("default-src 'none'");
      expect(words).toContain("frame-ancestors 'self'");
      expect(policy).not.toContain("script-src");
      expect(policy).not.toContain("unsafe-eval");
      expect(policy).not.toContain("allow-scripts");
      expect(policy).not.toContain("allow-same-origin");
    }
    expect(FILE_CONTENT_SECURITY_POLICY.split(";").map((w) => w.trim())).toContain("sandbox");
    expect(PDF_CONTENT_SECURITY_POLICY).not.toContain("sandbox");
  });

  test("files the server writes itself keep their fixed type", () => {
    const logo = storedFileHeaders({ fileName: "logo-192.png", file: { made: "logo" }, size: 10, cacheControl: "public, max-age=60" });
    expect(logo["Content-Type"]).toBe("image/png");
    expect(logo["Content-Disposition"]).toStartWith("inline;");
    expect(logo["Content-Length"]).toBe("10");
    expect(logo["Cache-Control"]).toBe("public, max-age=60");

    const exported = storedFileHeaders({ fileName: "Patient.ndjson", file: { made: "export-file" }, cacheControl: "no-store" });
    expect(exported["Content-Type"]).toBe("application/fhir+ndjson");
    expect(exported["Content-Disposition"]).toStartWith("attachment;");
    expect(exported["Content-Length"]).toBeUndefined();

    const backup = storedFileHeaders({ fileName: "b.firstline-backup", file: { made: "backup-copy" }, cacheControl: "no-store" });
    expect(backup["Content-Type"]).toBe("application/octet-stream");
    expect(backup["Content-Disposition"]).toBe(`attachment; filename="b.firstline-backup"; filename*=UTF-8''b.firstline-backup`);
    for (const h of [logo, exported, backup]) {
      expect(h["X-Content-Type-Options"]).toBe("nosniff");
      expect(h["Content-Security-Policy"]).toBe(FILE_CONTENT_SECURITY_POLICY);
    }
  });

  test("transfer headers are added and never replace the file's own", () => {
    const h = storedFileHeaders({
      fileName: "Patient.ndjson",
      file: { made: "export-file" },
      cacheControl: "no-store",
      transfer: {
        Vary: "Accept-Encoding",
        "Content-Encoding": "gzip",
        "Content-Type": "text/html",
        "Content-Security-Policy": "default-src *",
        "X-Content-Type-Options": "off",
        "Content-Disposition": "inline",
      },
    });
    expect(h.Vary).toBe("Accept-Encoding");
    expect(h["Content-Encoding"]).toBe("gzip");
    expect(h["Content-Type"]).toBe("application/fhir+ndjson");
    expect(h["Content-Security-Policy"]).toBe(FILE_CONTENT_SECURITY_POLICY);
    expect(h["X-Content-Type-Options"]).toBe("nosniff");
    expect(h["Content-Disposition"]).toStartWith("attachment;");
  });
});

describe("storedFileResponse", () => {
  test("200 with the body and the headers", async () => {
    const res = storedFileResponse(JPEG, {
      fileName: "photo.jpg",
      file: { uploaded: { start: JPEG, storedType: "text/html" } },
      size: JPEG.length,
      cacheControl: "no-store",
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("content-length")).toBe(String(JPEG.length));
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(JPEG);
  });

  test("no body for HEAD", async () => {
    const res = storedFileResponse(null, { fileName: "a.pdf", file: { uploaded: { start: PDF, storedType: undefined } }, size: 8, cacheControl: "no-store" });
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(await res.text()).toBe("");
  });
});

describe("readStreamStart", () => {
  const streamOf = (chunks: Uint8Array[], onCancel?: () => void) => {
    let i = 0;
    return new ReadableStream<Uint8Array>({
      pull(controller) {
        if (i < chunks.length) controller.enqueue(chunks[i++]);
        else controller.close();
      },
      cancel() {
        onCancel?.();
      },
    });
  };
  const all = async (stream: ReadableStream<Uint8Array>) => new Uint8Array(await new Response(stream).arrayBuffer());

  test("the start and the whole file, across small chunks", async () => {
    const chunks = [bytes("01 02"), bytes("03"), bytes("04 05 06"), bytes("07 08")];
    const { start, body } = await readStreamStart(streamOf(chunks), 4);
    expect(start).toEqual(bytes("01 02 03 04"));
    expect(await all(body)).toEqual(bytes("01 02 03 04 05 06 07 08"));
  });

  test("a file shorter than the start asked for", async () => {
    const { start, body } = await readStreamStart(streamOf([bytes("01 02 03")]), 4096);
    expect(start).toEqual(bytes("01 02 03"));
    expect(await all(body)).toEqual(bytes("01 02 03"));
  });

  test("an empty file", async () => {
    const { start, body } = await readStreamStart(streamOf([]), 16);
    expect(start.length).toBe(0);
    expect((await all(body)).length).toBe(0);
  });

  test("one large chunk is passed on whole", async () => {
    const big = new Uint8Array(100_000).map((_, i) => i % 251);
    const { start, body } = await readStreamStart(streamOf([big]), 16);
    expect(start).toEqual(big.subarray(0, 16));
    expect(await all(body)).toEqual(big);
  });

  test("giving up on the body lets go of the source", async () => {
    let cancelled = 0;
    const { body } = await readStreamStart(streamOf([bytes("01 02"), bytes("03 04"), bytes("05")], () => cancelled++), 2);
    await body.cancel();
    expect(cancelled).toBe(1);
  });
});
