// apps/web/lib/storage/fileRules.test.ts
import { describe, expect, test } from "bun:test";
import {
  DOWNLOAD_ONLY_TYPE,
  SHOWN_IN_PLACE_TYPES,
  mediaTypeOf,
  servedFileType,
  sniffFile,
} from "./fileRules";
import { bytes, iso, pad } from "@/lib/testing/fileBytes";

const PAGE = bytes("'<!doctype html><html><script>alert(1)</script></html>'");
const DRAWING = bytes(`'<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'`);

describe("sniffFile", () => {
  const cases: [string, Uint8Array, string | null][] = [
    ["JPEG", bytes("ff d8 ff e0 00 10", "'JFIF'"), "jpeg"],
    ["PNG", bytes("89", "'PNG'", "0d 0a 1a 0a 00 00 00 0d", "'IHDR'"), "png"],
    ["GIF", bytes("'GIF89a'", "a0 00 78 00"), "gif"],
    ["WebP", bytes("'RIFF'", "34 0c 00 00", "'WEBPVP8 '"), "webp"],
    ["HEIC", iso("heic"), "heic"],
    ["HEIF (mif1)", iso("mif1"), "heif"],
    ["AVIF", iso("avif"), "avif"],
    ["BMP", pad(bytes("'BM'", "36 e1 00 00 00 00 00 00 36 00 00 00 28 00 00 00")), "bmp"],
    ["TIFF, little end first", bytes("49 49 2a 00 08 00 00 00"), "tiff"],
    ["TIFF, big end first", bytes("4d 4d 00 2a 00 00 00 08"), "tiff"],
    ["PDF", bytes("'%PDF-1.4'", "0a 25 e2 e3 cf d3"), "pdf"],
    ["PDF after a few stray bytes", bytes("ef bb bf 0a 0a", "'%PDF-1.7'", "0a"), "pdf"],
    ["WAV", bytes("'RIFF'", "46 77 01 00", "'WAVEfmt '"), "wav"],
    ["MP3 with a tag", bytes("'ID3'", "04 00 00 00 00 00 22", "'TSSE'"), "mp3"],
    ["MP3 without a tag", bytes("ff fb 50 c4 00 00 0a 2c"), "mp3"],
    ["AAC stream", bytes("ff f1 50 40 20 ff fc dc"), "aac"],
    ["FLAC", bytes("'fLaC'", "00 00 00 22"), "flac"],
    ["CAF", bytes("'caff'", "00 01 00 00", "'desc'"), "caf"],
    ["AMR", bytes("'#!AMR'", "0a"), "amr"],
    ["AIFF", bytes("'FORM'", "00 00 10 00", "'AIFFCOMM'"), "aiff"],
    ["M4A", iso("M4A "), "m4a"],
    ["MP4", iso("isom"), "mp4"],
    ["MP4 (mp42)", iso("mp42"), "mp4"],
    ["3GP", iso("3gp4"), "3gp"],
    ["QuickTime", iso("qt  "), "mov"],
    ["QuickTime without a brand box", bytes("00 00 00 08", "'wide'", "00 00 10 00", "'mdat'"), "mov"],
    ["Ogg", bytes("'OggS'", "00 02 00 00 00 00 00 00"), "ogg"],
    ["WebM", pad(bytes("1a 45 df a3 9f 42 86 81 01 42 f7 81 01 42 f2 81 04 42 f3 81 08 42 82 84", "'webm'")), "webm"],
    ["Matroska that is not WebM", pad(bytes("1a 45 df a3 a3 42 86 81 01 42 82 88", "'matroska'")), null],
    ["zip (new Office files)", bytes("'PK'", "03 04 14 00 00 00 00 00"), "zip"],
    ["old Office container", bytes("d0 cf 11 e0 a1 b1 1a e1 00 00"), "ole"],
    ["a web page", PAGE, null],
    ["an SVG drawing", DRAWING, null],
    ["plain text", bytes("'name,value'", "0a", "'Zz made-up,1'"), null],
    ["text that begins like a tag name", bytes("'ID3 is the tag of an MP3 file'"), null],
    ["UTF-16 text", bytes("ff fe 41 00 42 00 43 00"), null],
    ["AVI (a RIFF file that is neither WebP nor WAV)", bytes("'RIFF'", "00 10 00 00", "'AVI LIST'"), null],
    ["nothing", new Uint8Array(0), null],
    ["zeros", new Uint8Array(64), null],
  ];
  test.each(cases)("%s", (_name, start, format) => {
    expect(sniffFile(start)).toBe(format as ReturnType<typeof sniffFile>);
  });

  test("a PDF header further in than the first 1024 bytes does not count", () => {
    const late = new Uint8Array(2048).fill(0x20);
    late.set(bytes("'%PDF-1.4'"), 1500);
    expect(sniffFile(late)).toBeNull();
    const early = new Uint8Array(2048).fill(0x20);
    early.set(bytes("'%PDF-1.4'"), 900);
    expect(sniffFile(early)).toBe("pdf");
  });
});

describe("the types a browser may show in place", () => {
  test("pictures, sound, video and PDF only", () => {
    for (const type of SHOWN_IN_PLACE_TYPES) {
      expect(type).toMatch(/^(image|audio|video)\/[a-z0-9.+-]+$|^application\/pdf$/);
    }
  });

  test("nothing that can carry a script", () => {
    for (const type of ["text/html", "image/svg+xml", "application/xhtml+xml", "text/xml", "application/xml", "text/plain", DOWNLOAD_ONLY_TYPE]) {
      expect(SHOWN_IN_PLACE_TYPES.has(type)).toBe(false);
    }
  });

  test("a container that holds sound or video takes the type asked for", () => {
    expect(mediaTypeOf("mp4", "audio")).toBe("audio/mp4");
    expect(mediaTypeOf("mp4", "video")).toBe("video/mp4");
    expect(mediaTypeOf("webm", "audio")).toBe("audio/webm");
    expect(mediaTypeOf("zip", "video")).toBeNull();
  });
});

describe("servedFileType", () => {
  const jpeg = bytes("ff d8 ff e0 00 10", "'JFIF'");
  const png = bytes("89", "'PNG'", "0d 0a 1a 0a");
  const pdf = bytes("'%PDF-1.4'", "0a");
  const download = { contentType: DOWNLOAD_ONLY_TYPE, inPlace: false };

  test("the content decides, not the stored type", () => {
    expect(servedFileType({ start: png, storedType: "image/jpeg", name: "photo_1.jpg" })).toEqual({
      contentType: "image/png",
      inPlace: true,
    });
    expect(servedFileType({ start: pdf, storedType: "image/jpeg", name: "Scan" })).toEqual({
      contentType: "application/pdf",
      inPlace: true,
    });
    expect(servedFileType({ start: jpeg, storedType: "text/html", name: "x.html" }).contentType).toBe("image/jpeg");
  });

  test("a web page is a download whatever it was stored as", () => {
    for (const storedType of ["text/html", "image/png", "image/jpeg", "application/pdf", "image/svg+xml", "", undefined, null]) {
      for (const name of ["page.html", "page.png", "page.pdf", "page"]) {
        expect(servedFileType({ start: PAGE, storedType, name })).toEqual(download);
      }
    }
    expect(servedFileType({ start: DRAWING, storedType: "image/svg+xml", name: "drawing.svg" })).toEqual(download);
  });

  test("documents that are not PDF are downloads", () => {
    const word = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    expect(servedFileType({ start: bytes("'PK'", "03 04 14 00"), storedType: word, name: "letter.docx" })).toEqual(download);
    expect(servedFileType({ start: bytes("d0 cf 11 e0 a1 b1 1a e1"), storedType: "application/msword", name: "old.doc" })).toEqual(download);
    expect(servedFileType({ start: bytes("'Made-up note'"), storedType: "text/plain", name: "notes.txt" })).toEqual(download);
  });

  test("an MP4 or WebM container is sound or video by what was stored and by its name", () => {
    expect(servedFileType({ start: iso("isom"), storedType: "audio/mp4", name: "audio_message.wav" }).contentType).toBe("audio/mp4");
    expect(servedFileType({ start: iso("isom"), storedType: "video/mp4", name: "clip.mp4" }).contentType).toBe("video/mp4");
    expect(servedFileType({ start: iso("isom"), storedType: "", name: "note.m4a" }).contentType).toBe("audio/mp4");
    expect(servedFileType({ start: iso("isom"), storedType: "", name: "clip" }).contentType).toBe("video/mp4");
    expect(servedFileType({ start: bytes("'OggS'", "00 02"), storedType: "", name: "voice" }).contentType).toBe("audio/ogg");
  });

  test("sound in a format with no fixed first bytes keeps a stored sound type", () => {
    const unknown = new Uint8Array(64).fill(7);
    expect(servedFileType({ start: unknown, storedType: "audio/mpeg", name: "a.mp3" })).toEqual({ contentType: "audio/mpeg", inPlace: true });
    expect(servedFileType({ start: unknown, storedType: "audio/x-m4a; charset=binary", name: "a" }).contentType).toBe("audio/mp4");
    expect(servedFileType({ start: unknown, storedType: "", name: "voice.ogg" }).contentType).toBe("audio/ogg");
    expect(servedFileType({ start: unknown, storedType: "application/octet-stream", name: "clip.mp4" }).contentType).toBe("video/mp4");
    // A stored sound type the table does not know is not passed on.
    expect(servedFileType({ start: unknown, storedType: "audio/x-made-up", name: "a" })).toEqual(download);
  });

  test("a picture or PDF type the content does not back is not passed on", () => {
    const unknown = new Uint8Array(64).fill(7);
    expect(servedFileType({ start: unknown, storedType: "image/png", name: "a.png" })).toEqual(download);
    expect(servedFileType({ start: unknown, storedType: "application/pdf", name: "a.pdf" })).toEqual(download);
    expect(servedFileType({ start: unknown, storedType: "", name: "a.jpg" })).toEqual(download);
  });

  test("without the first bytes only stored sound and video types are shown", () => {
    expect(servedFileType({ start: null, storedType: "audio/ogg", name: "v.ogg" }).inPlace).toBe(true);
    expect(servedFileType({ start: null, storedType: "image/jpeg", name: "p.jpg" })).toEqual(download);
    expect(servedFileType({ start: new Uint8Array(0), storedType: "text/html", name: "p.html" })).toEqual(download);
  });

  test("every answer is a type from the table or the download type", () => {
    const starts = [jpeg, png, pdf, PAGE, DRAWING, iso("isom"), iso("heic"), new Uint8Array(0), null];
    const stored = ["text/html", "image/svg+xml", "application/xhtml+xml", "text/javascript", "audio/mp4", "video/webm", "x", ""];
    for (const start of starts) {
      for (const storedType of stored) {
        const served = servedFileType({ start, storedType, name: "file.html" });
        expect(SHOWN_IN_PLACE_TYPES.has(served.contentType) || served.contentType === DOWNLOAD_ONLY_TYPE).toBe(true);
        expect(served.inPlace).toBe(served.contentType !== DOWNLOAD_ONLY_TYPE);
      }
    }
  });
});
