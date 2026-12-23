// apps/web/lib/storage/uploadRules.guard.test.ts
//
// Every route that takes a file upload reads its request through a size limit:
// uploadBody (lib/storage/fileRules.ts), or one of the listed readers that
// carry a limit of their own. Checked here over the source, like the proxy and
// demo tests that find upload routes by their `.formData()` call.
//
// A new upload route: read the form with
//   const upload = await uploadBody(request, uploadLimit("photo"));
//   if (!upload.ok) return NextResponse.json({ error: upload.message }, { status: upload.status });
//   const formData = await upload.body.formData();

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");

/** Upload routes that read their form another way, and the limit each has. */
const OWN_LIMIT: Record<string, { reads: RegExp; why: string }> = {
  "app/api/admin/POST/backups/upload/route.ts": {
    reads: /boundedBody\(request, singleUploadMaxBytes\(\)\)\)\.formData\(\)/,
    why: "a backup in one request: BACKUP_SINGLE_UPLOAD_MAX_MB, read with boundedBody",
  },
  "app/api/admin/POST/backups/upload-encrypted/route.ts": {
    reads: /boundedBody\(request, singleUploadMaxBytes\(\)\)\)\.formData\(\)/,
    why: "a backup in one request: BACKUP_SINGLE_UPLOAD_MAX_MB, read with boundedBody",
  },
  "app/api/setup/upload-and-preview/route.ts": {
    reads: /maxBytes: singleUploadMaxBytes\(\)[\s\S]*gate\.body\.formData\(\)/,
    why: "the setup page's backup: the same limit, read by the setup gate",
  },
  "app/api/admin/data-exchange/jobs/route.ts": {
    reads: /length > IMPORT_LIMITS\.maxFileBytes[\s\S]*request\.formData\(\)/,
    why: "an administrator's import file: IMPORT_LIMITS, checked against the stated length",
  },
};

function uploadRoutes(dir = join(WEB, "app", "api")): { file: string; source: string }[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return uploadRoutes(full);
    if (!/^route\.(ts|js)$/.test(name)) return [];
    const source = readFileSync(full, "utf8");
    if (!/\.formData\(\)/.test(source)) return []; // the same test as proxy.uploads.test.ts
    return [{ file: relative(WEB, full), source }];
  });
}

const routes = uploadRoutes();

describe("every upload route reads its request through a size limit", () => {
  test("finds the upload routes", () => {
    expect(routes.length).toBeGreaterThanOrEqual(18);
    for (const file of Object.keys(OWN_LIMIT)) {
      expect(routes.map((r) => r.file)).toContain(file);
    }
  });

  test("each one reads its form from uploadBody, or is listed with its own limit", () => {
    const problems: string[] = [];
    for (const { file, source } of routes) {
      const own = OWN_LIMIT[file];
      if (own) {
        if (!own.reads.test(source)) problems.push(`${file}: no longer reads its form as listed (${own.why})`);
        continue;
      }
      const reads = [...source.matchAll(/(\w+(?:\.\w+)*)\.formData\(\)/g)].map((m) => m[1]);
      if (!/\bawait uploadBody\(\s*\w+,/.test(source)) {
        problems.push(`${file}: read the request with uploadBody(request, limit)`);
      }
      for (const from of reads) {
        if (from !== "upload.body") problems.push(`${file}: ${from}.formData() reads the request without a limit`);
      }
      if (!/if \(!upload\.ok\)\s*\{?\s*return /.test(source)) {
        problems.push(`${file}: answer the refusal uploadBody gives`);
      }
    }
    expect(problems).toEqual([]);
  });
});
