import { describe, expect, test } from "bun:test";
import { pdfViewerSource, isProxiedPdfSource, sameOriginMediaUrl } from "./pdfSource";

const ORIGIN = "https://clinic.example.org";

describe("pdfViewerSource", () => {
  test("a signed storage URL goes through the app's proxy, without its signature", () => {
    const signed =
      "https://storage.example.org/files/prod/patient-media/p1/scan.pdf?X-Amz-Signature=abc&X-Amz-Expires=3600";
    const out = pdfViewerSource(signed, ORIGIN);
    expect(out.startsWith("/api/media/get-signed-url?")).toBe(true);
    const params = new URLSearchParams(out.split("?")[1]);
    expect(params.get("proxy")).toBe("true");
    expect(params.get("filePath")).toBe(
      "https://storage.example.org/files/prod/patient-media/p1/scan.pdf",
    );
    expect(out).not.toContain("Signature");
    expect(isProxiedPdfSource(out)).toBe(true);
  });

  test("a bare storage key goes through the proxy", () => {
    const out = pdfViewerSource("prod/patient-media/p1/a b.pdf", ORIGIN);
    expect(new URLSearchParams(out.split("?")[1]).get("filePath")).toBe(
      "prod/patient-media/p1/a b.pdf",
    );
  });

  test("local previews and same-origin addresses are used as given", () => {
    for (const src of [
      "blob:https://clinic.example.org/1234",
      "data:application/pdf;base64,JVBERi0=",
      "/api/media/get-signed-url?filePath=x.pdf&proxy=true",
      "/files/x.pdf",
      `${ORIGIN}/files/x.pdf`,
    ]) {
      expect(pdfViewerSource(src, ORIGIN)).toBe(src);
    }
    expect(isProxiedPdfSource("blob:https://clinic.example.org/1234")).toBe(false);
  });

  test("never points at an outside viewer page", () => {
    const out = pdfViewerSource("https://storage.example.org/b/k.pdf", ORIGIN);
    expect(out.startsWith("/")).toBe(true);
    expect(out).not.toContain("viewer.html");
  });

  test("a protocol-relative address is not treated as same-origin", () => {
    expect(pdfViewerSource("//storage.example.org/b/k.pdf", ORIGIN).startsWith("/api/")).toBe(
      true,
    );
  });
});

describe("sameOriginMediaUrl", () => {
  test("Open and Download links for a stored file stay on the app's origin", () => {
    const signed =
      "https://storage.example.org/files/prod/missions/m1/briefing.pdf?X-Amz-Signature=abc";
    const out = sameOriginMediaUrl(signed, ORIGIN);
    expect(out.startsWith("/api/media/get-signed-url?")).toBe(true);
    expect(out).not.toContain("Signature");
    expect(sameOriginMediaUrl("prod/internal-messages-documents/t1/notes.docx", ORIGIN)).toBe(
      "/api/media/get-signed-url?filePath=prod%2Finternal-messages-documents%2Ft1%2Fnotes.docx&proxy=true",
    );
  });

  test("is the address the PDF viewer frames", () => {
    for (const src of [
      "https://storage.example.org/b/k.pdf?sig=1",
      "prod/missions/m1/a.pdf",
      "blob:https://clinic.example.org/1234",
    ]) {
      expect(sameOriginMediaUrl(src, ORIGIN)).toBe(pdfViewerSource(src, ORIGIN));
    }
  });
});
