// apps/web/lib/storage/storageDoor.guard.test.ts
//
// Object storage has one door in the web app: lib/storage/ (storageService).
// Every read, write, delete and signed link goes through it, so a rule about
// stored files (who may open them, how they are answered, and later how they
// are encrypted) is written once. Checked here, over the source: no file
// outside lib/storage/ imports the S3 client packages or names their commands.
//
// A new need (a stream, a copy, a check): add a method to storageService.
// ALLOWED stays empty; an entry needs the file and the reason.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const DOOR = "lib/storage/";
const SELF = "lib/storage/storageDoor.guard.test.ts";
const SKIPPED_DIRS = new Set(["node_modules", ".next", "out", "public", ".turbo"]);

/** Files outside lib/storage/ that may use the S3 client, with the reason. Empty on purpose. */
const ALLOWED: Record<string, string> = {};

/** Code files, and copies of code files kept under another ending (route.ts.old). */
const CODE = /\.[cm]?[jt]sx?($|\.)/;

function codeFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name)) out.push(...codeFiles(join(dir, entry.name)));
    } else if (CODE.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

const PACKAGES = /["'`]@aws-sdk\/(?:client-s3|s3-request-presigner|lib-storage|s3-presigned-post)["'`]/;
const NAMES = /\b(?:S3Client|[A-Z][A-Za-z0-9]*(?:Object|Objects|Bucket|Multipart|Part|Parts)[A-Za-z0-9]*Command)\b/;

/** What in `text` reaches object storage without the door, or [] when nothing does. */
function storageUses(text: string): string[] {
  const hits: string[] = [];
  const pkg = text.match(PACKAGES);
  if (pkg) hits.push(pkg[0]);
  const name = text.match(NAMES);
  if (name) hits.push(name[0]);
  return hits;
}

/**
 * The same for a file at `path`. A test may name the commands the door sends when it
 * watches the door (lib/demo/senders.test.ts), so in tests only the packages count.
 */
function usesIn(path: string, text: string): string[] {
  if (/\.test\.[cm]?[jt]sx?$/.test(path)) {
    const pkg = text.match(PACKAGES);
    return pkg ? [pkg[0]] : [];
  }
  return storageUses(text);
}

const files = codeFiles(WEB).map((path) => ({
  path: relative(WEB, path),
  text: readFileSync(path, "utf8"),
}));

describe("one door to object storage", () => {
  test("the scan sees the app's source and knows what storage use looks like", () => {
    expect(files.length).toBeGreaterThan(500);
    const door = files.find((f) => f.path === "lib/storage/storage-service.ts");
    expect(door && storageUses(door.text).length).toBe(2);
    expect(storageUses('import { S3Client } from "@aws-sdk/client-s3";')).toHaveLength(2);
    expect(storageUses("await client.send(new PutObjectCommand({ Bucket }))")).toEqual(["PutObjectCommand"]);
    expect(storageUses("new GetObjectCommand(x); new DeleteObjectCommand(y)")).toEqual(["GetObjectCommand"]);
    expect(storageUses("import { getSignedUrl } from '@aws-sdk/s3-request-presigner'")).toHaveLength(1);
    expect(storageUses("await storageService.getSignedUrl(key, 3600)")).toEqual([]);
    expect(CODE.test("route.ts.backup")).toBe(true);
    expect(CODE.test("readme.md")).toBe(false);
    expect(usesIn("lib/x.test.ts", 'expect(sent[0].command).toBe("PutObjectCommand")')).toEqual([]);
    expect(usesIn("lib/x.test.ts", 'import { S3Client } from "@aws-sdk/client-s3"')).toHaveLength(1);
    expect(usesIn("lib/x.ts", 'const name = "PutObjectCommand"')).toEqual(["PutObjectCommand"]);
  });

  test("no file outside lib/storage/ uses the S3 client", () => {
    const outside = files
      .filter((f) => !f.path.startsWith(DOOR) && f.path !== SELF && !(f.path in ALLOWED))
      .filter((f) => usesIn(f.path, f.text).length > 0)
      .map((f) => `${f.path}: ${usesIn(f.path, f.text).join(", ")}`);
    expect(outside).toEqual([]);
  });

  test("the allow-list holds no file that no longer needs it", () => {
    const stale = Object.keys(ALLOWED).filter((path) => {
      const file = files.find((f) => f.path === path);
      return !file || usesIn(file.path, file.text).length === 0;
    });
    expect(stale).toEqual([]);
    expect(Object.keys(ALLOWED)).toEqual([]);
  });
});
