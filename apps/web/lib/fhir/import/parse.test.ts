import { describe, expect, test } from "bun:test";
import { gzipSync } from "node:zlib";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FhirResource } from "fhir/r4";
import {
  DEFAULT_PARSE_LIMITS,
  ImportFileError,
  parseImportFile,
  type ParseLimits,
} from "./parse";
import {
  FIXTURE_FOLDERS,
  fixtureFiles,
  fixtureNdjson,
  makeZip,
  unknownCodesBundle,
} from "./testSupport";

async function collect(input: string | Uint8Array, limits?: ParseLimits) {
  const resources: FhirResource[] = [];
  const summary = await parseImportFile(
    input,
    (r) => void resources.push(r),
    limits,
  );
  return { resources, summary };
}

const enc = (s: string) => new TextEncoder().encode(s);

async function expectRefused(promise: Promise<unknown>, code: string) {
  try {
    await promise;
    throw new Error("expected a refusal");
  } catch (e) {
    expect(e).toBeInstanceOf(ImportFileError);
    expect((e as ImportFileError).code).toBe(code as ImportFileError["code"]);
  }
}

describe("parseImportFile", () => {
  for (const folder of FIXTURE_FOLDERS) {
    const lines = fixtureNdjson(folder).split("\n").filter(Boolean).length;

    test(`${folder}: NDJSON, every line is a resource`, async () => {
      const { resources, summary } = await collect(enc(fixtureNdjson(folder)));
      expect(resources.length).toBe(lines);
      expect(summary.format).toBe("ndjson");
      expect(summary.issueCount).toBe(0);
    });

    test(`${folder}: zip of the folder (its manifest.json isn't a resource: one issue)`, async () => {
      const zip = makeZip(fixtureFiles(folder));
      const { resources, summary } = await collect(zip);
      expect(summary.format).toBe("zip");
      expect(resources.length).toBe(lines);
      expect(summary.issues.map((i) => [i.file, i.code])).toEqual([
        ["manifest.json", "not_resource"],
      ]);
      expect(summary.files).toBe(fixtureFiles(folder).length);
    });

    test(`${folder}: the same zip from a file on disk, stored and deflated entries`, async () => {
      const dir = mkdtempSync(join(tmpdir(), "parse-test-"));
      try {
        const files = fixtureFiles(folder).map((f, i) => ({
          ...f,
          store: i % 2 === 0,
        }));
        const path = join(dir, "export.zip");
        writeFileSync(path, makeZip(files));
        const { resources } = await collect(path);
        expect(resources.length).toBe(lines);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test(`${folder}: gzip of NDJSON`, async () => {
      const { resources, summary } = await collect(
        gzipSync(fixtureNdjson(folder)),
      );
      expect(summary.format).toBe("gzip");
      expect(resources.length).toBe(lines);
    });
  }

  test("a bulk-export manifest inside a zip is ignored quietly", async () => {
    const manifest = {
      transactionTime: "2026-12-13T00:00:00Z",
      request: "x",
      output: [],
    };
    const zip = makeZip([
      { name: "manifest.json", data: JSON.stringify(manifest, null, 2) },
      { name: "Patient.ndjson", data: '{"resourceType":"Patient","id":"x"}\n' },
    ]);
    const { resources, summary } = await collect(zip);
    expect(resources.length).toBe(1);
    expect(summary.issueCount).toBe(0);
  });

  test("a pretty-printed Bundle", async () => {
    const { resources, summary } = await collect(
      enc(JSON.stringify(unknownCodesBundle(), null, 2)),
    );
    expect(summary.format).toBe("json");
    expect(resources.map((r) => r.resourceType)).toEqual([
      "Patient",
      "Condition",
      "Condition",
      "AllergyIntolerance",
      "MedicationStatement",
      "FamilyMemberHistory",
      "Practitioner",
      "Immunization",
    ]);
  });

  test("a one-line Bundle reads as NDJSON and is flattened; BOM and CRLF are fine", async () => {
    const text = "\uFEFF" + JSON.stringify(unknownCodesBundle()) + "\r\n";
    const { resources } = await collect(enc(text));
    expect(resources.length).toBe(8);
  });

  test("OpenEMR's us-core-sex extension with a non-URI system is read without complaint", async () => {
    const patient = fixtureNdjson("openemr-8.6.0").split("\n")[0]
      ? fixtureFiles("openemr-8.6.0").find((f) => f.name === "Patient.ndjson")!
          .data
      : "";
    expect(patient).toContain('"system":"DataAbsentReason"');
    const { resources, summary } = await collect(enc(patient));
    expect(resources.length).toBe(10);
    expect(summary.issueCount).toBe(0);
  });

  test("bad lines are reported by position, without their content, and skipped", async () => {
    const text =
      '{"resourceType":"Patient","id":"a"}\nnot json at all Secret Name\n{"no":"type"}\n\n{"resourceType":"Patient","id":"b"}\n';
    const { resources, summary } = await collect(enc(text));
    expect(resources.map((r) => r.id)).toEqual(["a", "b"]);
    expect(summary.issueCount).toBe(2);
    expect(summary.issues.map((i) => [i.at, i.code])).toEqual([
      [2, "not_json"],
      [3, "not_resource"],
    ]);
    expect(JSON.stringify(summary)).not.toContain("Secret");
  });

  test("refuses a file that isn't JSON", async () => {
    await expectRefused(
      collect(enc("Name,DOB\nSomeone,1990-01-01\n")),
      "not_json",
    );
    await expectRefused(collect(enc("{ this is not json")), "not_json");
  });

  test("refuses an empty file and a file without resources", async () => {
    await expectRefused(collect(new Uint8Array()), "empty");
    await expectRefused(collect(enc('{"hello":"world"}\n')), "empty");
  });

  test("limits: file size", async () => {
    const limits = { ...DEFAULT_PARSE_LIMITS, maxFileBytes: 100 };
    await expectRefused(
      collect(enc(fixtureNdjson("openemr-8.6.0")), limits),
      "too_large",
    );
  });

  test("limits: number of files in a zip", async () => {
    const zip = makeZip(fixtureFiles("openemr-8.6.0"));
    await expectRefused(
      collect(zip, { ...DEFAULT_PARSE_LIMITS, maxFilesInZip: 3 }),
      "too_many_files",
    );
  });

  test("limits: unzipped size, also when the zip understates it", async () => {
    const zip = makeZip(fixtureFiles("openemr-8.6.0"));
    await expectRefused(
      collect(zip, { ...DEFAULT_PARSE_LIMITS, maxUnzippedBytes: 1000 }),
      "unzipped_too_large",
    );
    // Same zip with every declared size patched to 1 byte: the real inflated bytes still count.
    const lying = Buffer.from(zip);
    for (let i = 0; i + 4 <= lying.length; i++) {
      if (lying.readUInt32LE(i) === 0x02014b50) lying.writeUInt32LE(1, i + 24);
    }
    await expectRefused(
      collect(lying, { ...DEFAULT_PARSE_LIMITS, maxUnzippedBytes: 1000 }),
      "unzipped_too_large",
    );
  });

  test("limits: a gzip bomb stops at the unzipped limit", async () => {
    const bomb = gzipSync(Buffer.alloc(5_000_000, 0x20));
    await expectRefused(
      collect(bomb, { ...DEFAULT_PARSE_LIMITS, maxUnzippedBytes: 100_000 }),
      "unzipped_too_large",
    );
  });

  test("limits: one huge JSON document", async () => {
    const big = JSON.stringify(unknownCodesBundle(), null, 2);
    await expectRefused(
      collect(enc(big), { ...DEFAULT_PARSE_LIMITS, maxBundleBytes: 200 }),
      "bundle_too_large",
    );
  });

  test("zip: non-JSON entries are left out with a note; folders and macOS metadata ignored", async () => {
    const zip = makeZip([
      { name: "export/", data: "" },
      {
        name: "export/Patient.ndjson",
        data: '{"resourceType":"Patient","id":"x"}\n',
      },
      { name: "export/readme.txt", data: "hello" },
      { name: "__MACOSX/export/._Patient.ndjson", data: "junk" },
      {
        name: "export/Condition.ndjson.gz",
        data: gzipSync('{"resourceType":"Condition","id":"c"}\n'),
      },
    ]);
    const { resources, summary } = await collect(zip);
    expect(resources.map((r) => r.id)).toEqual(["x", "c"]);
    expect(summary.issues.map((i) => i.code)).toEqual(["skipped_file"]);
  });

  test("a broken zip is refused", async () => {
    const zip = makeZip(fixtureFiles("openemr-8.6.0"));
    await expectRefused(collect(zip.subarray(0, zip.length - 30)), "bad_zip");
  });
});
