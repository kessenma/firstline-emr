// apps/web/lib/storage/fileRules.test.ts
import { afterEach, describe, expect, test } from "bun:test";
import {
  DOWNLOAD_ONLY_TYPE,
  SHOWN_IN_PLACE_TYPES,
  UPLOAD_MAX_DEFAULT_MB,
  UPLOAD_TAKES,
  UPLOAD_TOO_LARGE_STATUS,
  checkUploadedFile,
  looksLikeText,
  mediaTypeOf,
  servedFileType,
  sniffFile,
  uploadBody,
  uploadLimit,
  uploadMaxBytes,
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
    ["Matroska that is not WebM", pad(bytes("1a 45 df a3 a3 42 86 81 01 42 82 88", "'matroska'")), "mkv"],
    ["zip (new Office files)", bytes("'PK'", "03 04 14 00 00 00 00 00"), "zip"],
    ["old Office container", bytes("d0 cf 11 e0 a1 b1 1a e1 00 00"), "ole"],
    ["a web page", PAGE, null],
    ["an SVG drawing", DRAWING, null],
    ["plain text", bytes("'name,value'", "0a", "'Zz made-up,1'"), null],
    ["text that begins like a tag name", bytes("'ID3 is the tag of an MP3 file'"), null],
    ["UTF-16 text", bytes("ff fe 41 00 42 00 43 00"), null],
    ["AVI", bytes("'RIFF'", "00 10 00 00", "'AVI LIST'"), "avi"],
    ["a RIFF file that is none of WebP, WAV and AVI", bytes("'RIFF'", "00 10 00 00", "'ACONanih'"), null],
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

describe("upload size limits", () => {
  const SETTINGS = ["UPLOAD_MAX_PHOTO_MB", "UPLOAD_MAX_AUDIO_MB", "UPLOAD_MAX_DOCUMENT_MB"] as const;
  const saved = Object.fromEntries(SETTINGS.map((name) => [name, process.env[name]]));
  afterEach(() => {
    for (const name of SETTINGS) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });
  const MB = 1024 * 1024;

  test("the defaults, in megabytes", () => {
    for (const name of SETTINGS) delete process.env[name];
    expect(UPLOAD_MAX_DEFAULT_MB).toEqual({ photo: 25, audio: 100, document: 50 });
    expect(uploadMaxBytes("photo")).toBe(25 * MB);
    expect(uploadMaxBytes("audio")).toBe(100 * MB);
    expect(uploadMaxBytes("document")).toBe(50 * MB);
  });

  test("each kind follows its own server setting", () => {
    process.env.UPLOAD_MAX_PHOTO_MB = "40";
    process.env.UPLOAD_MAX_AUDIO_MB = "0.5";
    process.env.UPLOAD_MAX_DOCUMENT_MB = "500";
    expect(uploadMaxBytes("photo")).toBe(40 * MB);
    expect(uploadMaxBytes("audio")).toBe(MB / 2);
    expect(uploadMaxBytes("document")).toBe(500 * MB);
  });

  test("a setting that is not a positive number leaves the default", () => {
    for (const bad of ["", "  ", "0", "-5", "lots", "NaN"]) {
      process.env.UPLOAD_MAX_PHOTO_MB = bad;
      expect(uploadMaxBytes("photo")).toBe(25 * MB);
    }
  });

  test("the refusal names the size and the setting", () => {
    process.env.UPLOAD_MAX_AUDIO_MB = "12";
    const limit = uploadLimit("audio");
    expect(limit.maxBytes).toBe(12 * MB);
    expect(limit.tooLargeMessage).toContain("12 MB");
    expect(limit.tooLargeMessage).toContain("UPLOAD_MAX_AUDIO_MB");
  });
});

describe("uploadBody", () => {
  const limit = { maxBytes: 1000, tooLargeMessage: "too large for this test" };
  const ROOM = 1024 * 1024; // what uploadBody allows for the form's other fields

  /** A request whose body arrives in chunks, counting how much of it was read. */
  function chunked(total: number, chunkSize: number, headers: Record<string, string> = {}) {
    const seen = { read: 0, cancelled: false };
    let left = total;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (left <= 0) return controller.close();
        const size = Math.min(chunkSize, left);
        left -= size;
        seen.read += size;
        controller.enqueue(new Uint8Array(size));
      },
      cancel() {
        seen.cancelled = true;
      },
    });
    const request = new Request("http://localhost/upload", {
      method: "POST",
      body,
      headers,
      duplex: "half",
    } as RequestInit);
    return { request, seen };
  }

  test("a form within the limit is handed on whole", async () => {
    const form = new FormData();
    form.append("file", new File([new Uint8Array(900).fill(7)], "a.jpg", { type: "image/jpeg" }));
    form.append("duration", "3");
    const result = await uploadBody(new Request("http://localhost/upload", { method: "POST", body: form }), limit);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const read = await result.body.formData();
    const file = read.get("file") as File;
    expect(file.name).toBe("a.jpg");
    expect(file.type).toBe("image/jpeg");
    expect(file.size).toBe(900);
    expect(new Uint8Array(await file.arrayBuffer()).every((b) => b === 7)).toBe(true);
    expect(read.get("duration")).toBe("3");
  });

  test("a stated length over the limit is refused; the rest is read and dropped, none kept", async () => {
    const total = limit.maxBytes + ROOM + 5000;
    const { request, seen } = chunked(total, 64 * 1024, { "content-length": String(total) });
    const result = await uploadBody(request, limit);
    expect(result).toEqual({ ok: false, status: UPLOAD_TOO_LARGE_STATUS, message: "too large for this test" });
    expect(UPLOAD_TOO_LARGE_STATUS).toBe(413);
    // Read to the end so the sender gets the answer, not a broken connection.
    expect(seen.read).toBe(total);
  });

  test("a stated length far over the limit is refused without reading any of it", async () => {
    const { request, seen } = chunked(5000, 10, { "content-length": String(8 * 1024 * 1024 * 1024) });
    const result = await uploadBody(request, limit);
    expect(result.ok).toBe(false);
    // At most the one chunk a stream prepares ahead of any reader.
    expect(seen.read).toBeLessThanOrEqual(10);
  });

  test("a body with no stated length is stopped once it passes the limit", async () => {
    const { request, seen } = chunked(3 * 1024 * 1024 * 1024, 8 * 1024 * 1024);
    const result = await uploadBody(request, limit);
    expect(result.ok).toBe(false);
    // Read past the limit only to drop it, and not to the end of a body this large.
    expect(seen.read).toBeGreaterThan(limit.maxBytes + ROOM);
    expect(seen.read).toBeLessThan(1.5 * 1024 * 1024 * 1024);
    expect(seen.cancelled).toBe(true);
  });

  test("the limit counts the file with room for the form around it", async () => {
    const under = chunked(limit.maxBytes + ROOM, 4096);
    expect((await uploadBody(under.request, limit)).ok).toBe(true);
    const over = chunked(limit.maxBytes + ROOM + 1, 4096);
    expect((await uploadBody(over.request, limit)).ok).toBe(false);
  });

  test("a request without a body", async () => {
    const result = await uploadBody(new Request("http://localhost/upload", { method: "POST" }), limit);
    expect(result.ok).toBe(true);
  });
});

describe("checkUploadedFile", () => {
  /** A made-up upload: these first bytes, this name, this stated type. */
  const upload = (start: Uint8Array, name: string, type: string) => new File([start], name, { type });
  const JPEG = bytes("ff d8 ff e0 00 10", "'JFIF'");
  const PNG = bytes("89", "'PNG'", "0d 0a 1a 0a 00 00 00 0d", "'IHDR'");
  const PDF = bytes("'%PDF-1.4'", "0a");
  const WAV = bytes("'RIFF'", "46 77 01 00", "'WAVEfmt '");
  const ZIP = bytes("'PK'", "03 04 14 00 00 00 00 00");
  const OLE = bytes("d0 cf 11 e0 a1 b1 1a e1 00 00");
  const WORD = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

  const stored = async (file: File, takes: readonly ("image" | "pdf" | "audio" | "video" | "office" | "text")[]) => {
    const checked = await checkUploadedFile(file, takes);
    return checked.ok ? checked.contentType : `refused ${checked.status}`;
  };

  test("the stored type is the one found in the file, not the one stated", async () => {
    expect(await stored(upload(JPEG, "photo.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toBe("image/jpeg");
    // What a phone sends for any picture from its library: a .jpg name and image/jpeg.
    expect(await stored(upload(PNG, "photo_1.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toBe("image/png");
    expect(await stored(upload(iso("heic"), "photo_1.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toBe("image/heic");
    expect(await stored(upload(JPEG, "photo", ""), UPLOAD_TAKES.photo)).toBe("image/jpeg");
    expect(await stored(upload(JPEG, "page.html", "text/html"), UPLOAD_TAKES.photo)).toBe("image/jpeg");
  });

  test("a chart file is a photo or a PDF, whichever its content is", async () => {
    expect(await stored(upload(PDF, "scan.pdf", "application/pdf"), UPLOAD_TAKES.photoOrPdf)).toBe("application/pdf");
    expect(await stored(upload(PDF, "Scan", "image/jpeg"), UPLOAD_TAKES.photoOrPdf)).toBe("application/pdf");
    expect(await stored(upload(JPEG, "photo.pdf", "application/pdf"), UPLOAD_TAKES.photoOrPdf)).toBe("image/jpeg");
  });

  test("content that is none of the kinds a route takes is refused", async () => {
    const refused = "refused 400";
    for (const [name, type] of [["page.png", "image/png"], ["page.jpg", "image/jpeg"], ["page.html", "text/html"], ["page", ""]]) {
      expect(await stored(upload(PAGE, name, type), UPLOAD_TAKES.photo)).toBe(refused);
      expect(await stored(upload(PAGE, name, type), UPLOAD_TAKES.photoOrPdf)).toBe(refused);
      expect(await stored(upload(PAGE, name, type), UPLOAD_TAKES.audio)).toBe(refused);
      expect(await stored(upload(PAGE, name, type), UPLOAD_TAKES.photoOrVideo)).toBe(refused);
    }
    expect(await stored(upload(DRAWING, "drawing.svg", "image/svg+xml"), UPLOAD_TAKES.photo)).toBe(refused);
    expect(await stored(upload(PDF, "photo.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toBe(refused);
    expect(await stored(upload(WAV, "note.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toBe(refused);
    expect(await stored(upload(JPEG, "note.wav", "audio/wav"), UPLOAD_TAKES.audio)).toBe(refused);
    expect(await stored(upload(ZIP, "photo.jpg", "image/jpeg"), UPLOAD_TAKES.photoOrPdf)).toBe(refused);
    expect(await stored(upload(new Uint8Array(64).fill(7), "photo.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toBe(refused);
  });

  test("the refusal says what the route takes", async () => {
    const checked = await checkUploadedFile(upload(PAGE, "page.png", "image/png"), UPLOAD_TAKES.photoOrPdf);
    expect(checked).toEqual({
      ok: false,
      status: 400,
      message: "This file can't be stored here: its content is not a photo (JPEG, PNG, GIF, WebP or HEIC) or a PDF.",
    });
  });

  test("an empty file is refused", async () => {
    expect(await checkUploadedFile(upload(new Uint8Array(0), "photo.jpg", "image/jpeg"), UPLOAD_TAKES.photo)).toEqual({
      ok: false,
      status: 400,
      message: "The file is empty.",
    });
  });

  test("voice notes: every recording format, stored as sound", async () => {
    expect(await stored(upload(WAV, "audio.wav", "audio/wav"), UPLOAD_TAKES.audio)).toBe("audio/wav");
    expect(await stored(upload(iso("M4A "), "doctor.m4a", "audio/mp4"), UPLOAD_TAKES.audio)).toBe("audio/mp4");
    // A browser's recorder writes an MP4 or WebM container and may call it video.
    expect(await stored(upload(iso("isom"), "audio_message.wav", "audio/mp4"), UPLOAD_TAKES.audio)).toBe("audio/mp4");
    expect(await stored(upload(iso("isom"), "recording.mp4", "video/mp4"), UPLOAD_TAKES.audio)).toBe("audio/mp4");
    expect(await stored(upload(bytes("'OggS'", "00 02"), "voice.ogg", ""), UPLOAD_TAKES.audio)).toBe("audio/ogg");
    // The stated type is not what makes it sound.
    expect(await stored(upload(WAV, "note.bin", "application/octet-stream"), UPLOAD_TAKES.audio)).toBe("audio/wav");
  });

  test("feedback: a picture or a video; a container is video unless stated as sound", async () => {
    expect(await stored(upload(iso("isom"), "clip.mp4", "video/mp4"), UPLOAD_TAKES.photoOrVideo)).toBe("video/mp4");
    expect(await stored(upload(iso("qt  "), "clip.mov", "video/quicktime"), UPLOAD_TAKES.photoOrVideo)).toBe("video/quicktime");
    expect(await stored(upload(iso("isom"), "attachment_1.jpg", "image/jpeg"), UPLOAD_TAKES.photoOrVideo)).toBe("video/mp4");
    expect(await stored(upload(PNG, "shot.png", "image/png"), UPLOAD_TAKES.photoOrVideo)).toBe("image/png");
    expect(await stored(upload(WAV, "note.wav", "audio/wav"), UPLOAD_TAKES.photoOrVideo)).toBe("refused 400");
  });

  test("staff documents: PDF, Word and Excel by container and name, text and CSV by name", async () => {
    const takes = UPLOAD_TAKES.document;
    expect(await stored(upload(PDF, "letter.pdf", "application/pdf"), takes)).toBe("application/pdf");
    expect(await stored(upload(ZIP, "letter.docx", WORD), takes)).toBe(WORD);
    expect(await stored(upload(ZIP, "sheet.XLSX", ""), takes)).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );
    expect(await stored(upload(OLE, "old.doc", "application/msword"), takes)).toBe("application/msword");
    expect(await stored(upload(OLE, "old.xls", ""), takes)).toBe("application/vnd.ms-excel");
    expect(await stored(upload(bytes("'Made-up note'", "0a"), "notes.txt", "text/plain"), takes)).toBe("text/plain; charset=utf-8");
    expect(await stored(upload(bytes("'name,value'", "0a"), "list.csv", "application/vnd.ms-excel"), takes)).toBe("text/csv; charset=utf-8");

    // The container has to be the one the name stands for.
    expect(await stored(upload(OLE, "letter.docx", WORD), takes)).toBe("refused 400");
    expect(await stored(upload(ZIP, "old.doc", "application/msword"), takes)).toBe("refused 400");
    expect(await stored(upload(ZIP, "bundle.zip", "application/zip"), takes)).toBe("refused 400");
    // Text is stored as text only under a text name; a web page is text, and stays text.
    expect(await stored(upload(PAGE, "page.html", "text/html"), takes)).toBe("refused 400");
    expect(await stored(upload(PAGE, "page.txt", "text/html"), takes)).toBe("text/plain; charset=utf-8");
    expect(await stored(upload(new Uint8Array(64).fill(7), "notes.txt", "text/plain"), takes)).toBe("refused 400");
    expect(await stored(upload(JPEG, "photo.jpg", "image/jpeg"), takes)).toBe("refused 400");
  });

  test("every stored picture, sound, video and PDF type is one a browser may be shown", async () => {
    const samples: [Uint8Array, string, readonly ("image" | "pdf" | "audio" | "video")[]][] = [
      [JPEG, "a", UPLOAD_TAKES.photo],
      [PNG, "a", UPLOAD_TAKES.photo],
      [iso("heic"), "a", UPLOAD_TAKES.photo],
      [PDF, "a", UPLOAD_TAKES.photoOrPdf],
      [WAV, "a", UPLOAD_TAKES.audio],
      [iso("isom"), "a", UPLOAD_TAKES.audio],
      [iso("isom"), "a", UPLOAD_TAKES.photoOrVideo],
    ];
    for (const [start, name, takes] of samples) {
      const checked = await checkUploadedFile(upload(start, name, ""), takes);
      expect(checked.ok).toBe(true);
      if (checked.ok) expect(SHOWN_IN_PLACE_TYPES.has(checked.contentType)).toBe(true);
    }
  });

  test("only the first bytes of the file are read", async () => {
    const asked: [number, number][] = [];
    const file = {
      name: "photo.jpg",
      type: "image/jpeg",
      size: 30 * 1024 * 1024,
      slice(start: number, end: number) {
        asked.push([start, end]);
        return { arrayBuffer: async () => pad(JPEG, end - start).buffer as ArrayBuffer };
      },
    };
    expect((await checkUploadedFile(file, UPLOAD_TAKES.photo)).ok).toBe(true);
    expect(asked).toEqual([[0, 4096]]);
  });
});

describe("looksLikeText", () => {
  test("text, with tabs and line ends", () => {
    expect(looksLikeText(bytes("'name,value'", "0d 0a 09", "'Zz made-up,1'"))).toBe(true);
    expect(looksLikeText(new TextEncoder().encode("Zoë's note: مرحبا"))).toBe(true);
    expect(looksLikeText(bytes("ff fe 41 00 42 00"))).toBe(true);
  });

  test("anything with a zero byte or a control character is not text", () => {
    expect(looksLikeText(bytes("'abc'", "00", "'def'"))).toBe(false);
    expect(looksLikeText(bytes("'abc'", "1b", "'[0m'"))).toBe(false);
    expect(looksLikeText(bytes("ff d8 ff e0 00 10"))).toBe(false);
  });
});
