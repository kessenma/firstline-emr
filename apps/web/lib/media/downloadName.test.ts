import { describe, expect, test } from "bun:test";
import { readFileSync } from "fs";
import { join } from "path";
import { downloadFileName } from "./downloadName";

describe("downloadFileName", () => {
  test("adds .pdf to a PDF whose name has no extension", () => {
    expect(
      downloadFileName({ name: "Zz made-up mission sheet", mimeType: "application/pdf" }),
    ).toBe("Zz made-up mission sheet.pdf");
  });

  test("keeps a name that already ends in the type's extension, in any case", () => {
    expect(downloadFileName({ name: "zz briefing.pdf", mimeType: "application/pdf" })).toBe(
      "zz briefing.pdf",
    );
    expect(downloadFileName({ name: "SCAN.PDF", mimeType: "application/pdf" })).toBe("SCAN.PDF");
    expect(downloadFileName({ name: "x-ray.JPEG", mimeType: "image/jpeg" })).toBe("x-ray.JPEG");
    expect(downloadFileName({ name: "x-ray.jpg", mimeType: "image/jpeg" })).toBe("x-ray.jpg");
  });

  test("a dot in the name is not an extension of the type", () => {
    expect(downloadFileName({ name: "Dr. Zz notes", mimeType: "application/pdf" })).toBe(
      "Dr. Zz notes.pdf",
    );
    expect(downloadFileName({ name: "v2.1 sheet", mimeType: "application/pdf" })).toBe(
      "v2.1 sheet.pdf",
    );
  });

  test("common image types get their extension", () => {
    const cases: [string, string][] = [
      ["image/jpeg", "jpg"],
      ["image/png", "png"],
      ["image/gif", "gif"],
      ["image/webp", "webp"],
      ["image/heic", "heic"],
      ["image/tiff", "tif"],
      ["image/svg+xml", "svg"],
    ];
    for (const [mimeType, ext] of cases) {
      expect(downloadFileName({ name: "Zz wound photo", mimeType })).toBe(`Zz wound photo.${ext}`);
    }
    expect(downloadFileName({ name: "Zz photo", mimeType: "IMAGE/PNG; charset=binary" })).toBe(
      "Zz photo.png",
    );
  });

  test("unknown content types leave the name alone", () => {
    expect(downloadFileName({ name: "Zz notes", mimeType: "text/plain" })).toBe("Zz notes");
    expect(downloadFileName({ name: "Zz clip", mimeType: "video/mp4" })).toBe("Zz clip");
    expect(downloadFileName({ name: "Zz file" })).toBe("Zz file");
  });

  test("without a MIME type: the viewer's pdf kind, then the file's own extension", () => {
    expect(downloadFileName({ name: "Zz sheet", mediaType: "pdf" })).toBe("Zz sheet.pdf");
    expect(
      downloadFileName({
        name: "Zz photo",
        url: "https://storage.example.org/b/prod/telegram/1/zz.png?X-Amz-Signature=abc",
      }),
    ).toBe("Zz photo.png");
    // A name with a known extension of its own is kept when nothing says otherwise.
    expect(
      downloadFileName({ name: "zz.jpg", url: "https://storage.example.org/b/zz.png" }),
    ).toBe("zz.jpg");
  });

  test("an empty name still saves under something", () => {
    expect(downloadFileName({ name: "  ", mimeType: "application/pdf" })).toBe("file.pdf");
  });
});

describe("MediaViewer downloads", () => {
  const src = readFileSync(join(import.meta.dir, "../../components/ui/MediaViewer.tsx"), "utf8");

  test("the header and fallback Download links save under the name with its extension", () => {
    expect(src).toContain("download={downloadName}");
    expect(src).toContain("download={saveAs}");
    expect(src).not.toContain("download={displayName(media)}");
    expect(src).not.toContain("download={name}");
  });

  test("a mission sheet opened with its content type saves as .pdf", async () => {
    const { mediaDownloadName } = await import("../../components/ui/MediaViewer");
    const media = {
      url: "https://storage.example.org/b/prod/missions/m1/zz-sheet?X-Amz-Signature=abc",
      fileName: "Zz made-up mission sheet",
      mimeType: "application/pdf",
    };
    expect(mediaDownloadName(media, "pdf")).toBe("Zz made-up mission sheet.pdf");
    expect(mediaDownloadName({ ...media, mimeType: undefined }, "pdf")).toBe(
      "Zz made-up mission sheet.pdf",
    );
  });
});
