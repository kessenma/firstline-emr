// iPhone photos (HEIC) from OpenEMR become JPEG patient files (Q104): recognising HEIC, the
// conversion itself, the attachment rewrite, and what the mapper and planner make of a converted
// and an unconvertible photo. Made-up data only (heicSample.ts).
import { describe, expect, test } from "bun:test";
import { decode as decodeJpeg } from "jpeg-js";
import type { DocumentReference, FhirResource } from "fhir/r4";
import type { ImportContext } from "../jobs/types";
import { FILE_REPORT_TYPE, IMPORTED_FILE_MAX_BYTES, sniffFileType } from "./files";
import {
  convertHeicAttachments,
  CONVERTED_FROM_URL,
  createHeicConverter,
  isHeic,
  jpegName,
  type HeicConverter,
} from "./heic";
import { BROKEN_HEIC, MADE_UP_HEIC_BASE64, MADE_UP_HEIC_SIZE } from "./heicSample";
import { mapResource } from "./mapResource";
import { HEIC_CONVERTED_NOTE } from "./mappers/shared";
import { emptyFacts, planImport } from "./plan";
import { documentToRead } from "../pull/step";

const HEIC = Buffer.from(MADE_UP_HEIC_BASE64, "base64");
const CTX: ImportContext = {
  serverUrl: "https://firstline.example.org",
  now: () => new Date("2026-12-14T12:00:00Z"),
  sourceSystem: "https://emr.example.org/apis/default/fhir",
};
const JOB = "11111111-2222-4333-8444-555555555555";
const patient = { resourceType: "Patient", id: "p-1", name: [{ family: "Zzheic", given: ["Made"] }] } as FhirResource;
const photo = (id: string, bytes: Buffer, contentType?: string): DocumentReference => ({
  resourceType: "DocumentReference",
  id,
  status: "current",
  subject: { reference: "Patient/p-1" },
  date: "2026-11-20T10:00:00+00:00",
  content: [
    {
      attachment: {
        ...(contentType ? { contentType } : {}),
        data: bytes.toString("base64"),
        title: "IMG_0001.HEIC",
        hash: "made-up",
      },
    },
  ],
});

describe("recognising HEIC", () => {
  test("HEIC and HEIF brands; not AVIF, JPEG or a short file", () => {
    expect(isHeic(HEIC)).toBe(true);
    expect(isHeic(BROKEN_HEIC)).toBe(true);
    const brand = (major: string, compatible = "") =>
      Buffer.from(`\x00\x00\x00\x20ftyp${major}\x00\x00\x00\x00${compatible}`.padEnd(32, "\x00"), "latin1");
    for (const b of ["heic", "heix", "hevc", "mif1", "msf1"]) expect(isHeic(brand(b))).toBe(true);
    expect(isHeic(brand("avif", "mif1"))).toBe(false);
    expect(isHeic(brand("mif1", "avif"))).toBe(false);
    expect(isHeic(brand("isom", "mp41"))).toBe(false);
    expect(isHeic(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe(false);
    expect(isHeic(new Uint8Array())).toBe(false);
    // Patient files never took HEIC as it is.
    expect(sniffFileType(HEIC)).toBeNull();
  });
  test("a .heic name becomes .jpg", () => {
    expect(jpegName("IMG_0001.HEIC")).toBe("IMG_0001.jpg");
    expect(jpegName("scan.heif")).toBe("scan.jpg");
    expect(jpegName("photo.jpg")).toBe("photo.jpg");
    expect(jpegName(undefined)).toBeUndefined();
  });
});

describe("conversion", () => {
  test("the made-up photo becomes a JPEG of the same size and colours", async () => {
    const jpeg = await createHeicConverter().toJpeg(HEIC);
    expect(sniffFileType(jpeg)).toBe("image/jpeg");
    const img = decodeJpeg(jpeg, { useTArray: true });
    expect({ width: img.width, height: img.height }).toEqual(MADE_UP_HEIC_SIZE);
    // Top-left of the gradient is dark blue (0, 0, 128) before both lossy steps.
    const [r, g, b] = img.data.subarray(0, 3);
    expect(r).toBeLessThan(24);
    expect(g).toBeLessThan(24);
    expect(Math.abs(b - 128)).toBeLessThan(24);
  });
  test("one converter handles several photos; a broken one throws", async () => {
    const converter = createHeicConverter();
    await converter.toJpeg(HEIC);
    await expect(converter.toJpeg(BROKEN_HEIC)).rejects.toThrow();
    expect(sniffFileType(await converter.toJpeg(HEIC))).toBe("image/jpeg");
    await expect(converter.toJpeg(Buffer.from("%PDF-1.7"))).rejects.toThrow();
  });
});

describe("the attachment, the mapper and the plan", () => {
  test("converted: JPEG bytes, type, size and name; marked; hash dropped", async () => {
    const doc = photo("h1", HEIC, "image/heic");
    expect(await convertHeicAttachments(doc, createHeicConverter())).toEqual({ converted: 1, failed: 0 });
    const a = doc.content[0].attachment;
    const bytes = Buffer.from(a.data!, "base64");
    expect(sniffFileType(bytes)).toBe("image/jpeg");
    expect(a).toMatchObject({ contentType: "image/jpeg", size: bytes.byteLength, title: "IMG_0001.jpg" });
    expect(a.hash).toBeUndefined();
    expect(a.extension).toEqual([{ url: CONVERTED_FROM_URL, valueCode: "image/heic" }]);
  });

  test("not converted: left as it was; other documents untouched", async () => {
    const broken = photo("h2", BROKEN_HEIC, "image/heic");
    const before = JSON.stringify(broken);
    expect(await convertHeicAttachments(broken, createHeicConverter())).toEqual({ converted: 0, failed: 1 });
    expect(JSON.stringify(broken)).toBe(before);
    const pdf = photo("h3", Buffer.from("%PDF-1.7\n% made-up\n"), "application/pdf");
    const pdfBefore = JSON.stringify(pdf);
    const never: HeicConverter = { toJpeg: () => Promise.reject(new Error("must not be called")) };
    expect(await convertHeicAttachments(pdf, never)).toEqual({ converted: 0, failed: 0 });
    expect(JSON.stringify(pdf)).toBe(pdfBefore);
  });

  test("too large to be a patient file: not converted, the mapper says too large", async () => {
    const big = Buffer.concat([HEIC, Buffer.alloc(IMPORTED_FILE_MAX_BYTES)]);
    const doc = photo("h4", big, "image/heic");
    const never: HeicConverter = { toJpeg: () => Promise.reject(new Error("must not be called")) };
    expect(await convertHeicAttachments(doc, never)).toEqual({ converted: 0, failed: 0 });
    expect(mapResource(doc, CTX)).toMatchObject({ kind: "file", file: { problem: "file_too_large" } });
  });

  test("a pull reads a linked HEIC photo like any image, so the plan step converts it", () => {
    const linked = { ...photo("h8", HEIC, "image/heic") };
    linked.content = [{ attachment: { contentType: "image/heic", url: "https://emr.example.org/fhir/Binary/8" } }];
    expect(documentToRead(linked as Parameters<typeof documentToRead>[0])).toBe("file");
  });

  test("plan: a converted photo is a JPEG patient file counted as converted; a broken one says why", async () => {
    const converter = createHeicConverter();
    const good = photo("h5", HEIC, "image/heic");
    // Without a declared type, too: the bytes say it is a photo, not text.
    const untyped = photo("h6", HEIC);
    const broken = photo("h7", BROKEN_HEIC);
    for (const d of [good, untyped, broken]) await convertHeicAttachments(d, converter);
    expect(mapResource(broken, CTX)).toMatchObject({ kind: "file", file: { problem: "file_heic_not_converted" } });

    const { writes, report } = planImport([patient, good, untyped, broken] as FhirResource[], emptyFacts(), CTX, {
      jobId: JOB,
      sourceSystem: CTX.sourceSystem,
      mode: "apply",
    });
    const files = writes.filter((w) => w.op === "create_file");
    expect(files).toHaveLength(2);
    for (const w of files) expect(w).toMatchObject({ file: { contentType: "image/jpeg" } });
    const row = report.byType[FILE_REPORT_TYPE];
    expect(row.new).toBe(2);
    expect(row.skipped).toEqual([
      expect.objectContaining({
        code: "file_heic_not_converted",
        count: 1,
        message: "An iPhone photo (HEIC) that couldn't be converted to JPEG; not imported",
      }),
    ]);
    expect(report.notes).toContain(`${HEIC_CONVERTED_NOTE} (2)`);
    expect(report.byType.DocumentReference).toBeUndefined();
  });
});
