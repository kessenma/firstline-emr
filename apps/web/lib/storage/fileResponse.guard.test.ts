// apps/web/lib/storage/fileResponse.guard.test.ts
//
// A stored file reaches a browser only through storedFileResponse
// (fileResponse.ts), which gives it a content type from the server's own table
// and the headers that keep a browser from running it. Checked here, over the
// source: no route or server module builds an answer with a body of its own,
// apart from the few listed below, none of which carries a stored file.
//
// A new route that answers with a file: call storedFileResponse. A new answer
// with a body that is not a stored file (an event stream, text written from
// the database): add its file to ANSWERS_WITHOUT_A_STORED_FILE with the reason.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const ROOTS = ["app", "lib", "proxy.ts"];
const HELPER = "lib/storage/fileResponse.ts";

/** Files that build an answer with a body, and what the body is. */
const ANSWERS_WITHOUT_A_STORED_FILE: Record<string, string> = {
  "app/api/patient/realtime/route.ts": "an event stream of change notices",
  "app/api/telegram-thread/realtime/route.ts": "an event stream of change notices",
  "app/api/admin/GET/chart-access/route.ts": "a CSV written from database rows, sent as a download",
  "app/api/oidc/[...oidc]/route.ts": "the sign-in error page, written by the server",
  "app/api/patient/notes/[id]/download.ts": "note text from the database, sent as a download",
  "app/api/i18n/[file]/route.ts": "the catalog script of a language, written by the server from its own catalog files",
  "lib/backup/parts/body.ts": "a request body wrapped to read its form; never sent to anyone",
  "lib/storage/fileRules.ts": "an upload's request body wrapped to read its form; never sent to anyone",
  "lib/push/wellKnown.ts": "the push gateway's registration token, as plain text, while its challenge is open",
  "lib/testAccounts/noRoute.ts": "this server's own answer for an address without a route, handed on as it came",
};

function sourceFiles(path: string): string[] {
  if (/\.tsx?$/.test(path)) return [path];
  const out: string[] = [];
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      out.push(...sourceFiles(join(path, entry.name)));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(join(path, entry.name));
    }
  }
  return out;
}

const files = ROOTS.flatMap((root) => sourceFiles(join(WEB, root))).map((path) => ({
  path: relative(WEB, path),
  text: readFileSync(path, "utf8"),
}));

/** `new Response(x` / `new NextResponse(x` where x is something other than no body or fixed text. */
function answersWithABody(text: string): string[] {
  const hits: string[] = [];
  for (const match of text.matchAll(/new\s+(?:Next)?Response\(\s*([^\s,)]*)/g)) {
    const first = match[1];
    const noBody = first === "" || first === "null" || first === "undefined";
    const fixedText = /^["'`]/.test(first) || first.startsWith("JSON.stringify");
    if (!noBody && !fixedText) hits.push(first);
  }
  return hits;
}

describe("answers that carry a stored file", () => {
  test("the scan sees the server's source", () => {
    expect(files.length).toBeGreaterThan(500);
    expect(files.some((f) => f.path === HELPER)).toBe(true);
    expect(answersWithABody("return new Response(object.body, { status: 200 });")).toEqual(["object.body"]);
    expect(answersWithABody("new NextResponse(\n  bytes,\n  {})")).toEqual(["bytes"]);
    expect(answersWithABody('new Response(null, { status: 404 }); new Response("no", {});')).toEqual([]);
  });

  test("only storedFileResponse builds an answer with a body, apart from the listed ones", () => {
    const builders = files
      .filter((f) => f.path !== HELPER && answersWithABody(f.text).length > 0)
      .map((f) => f.path);
    expect(builders.filter((path) => !(path in ANSWERS_WITHOUT_A_STORED_FILE))).toEqual([]);
  });

  test("every listed file still builds such an answer", () => {
    const stale = Object.keys(ANSWERS_WITHOUT_A_STORED_FILE).filter((path) => {
      const file = files.find((f) => f.path === path);
      return !file || answersWithABody(file.text).length === 0;
    });
    expect(stale).toEqual([]);
  });

  test("no route hands on the answer of a request it made itself", () => {
    // `return fetch(signedUrl)` would pass storage's own headers to the browser.
    const hits = files
      .filter((f) => f.path.startsWith("app/") && /return\s+(?:await\s+)?fetch\(/.test(f.text))
      .map((f) => f.path);
    expect(hits).toEqual([]);
  });

  test("the helper is what the file routes call", () => {
    const callers = files.filter((f) => /\bstoredFileResponse\(/.test(f.text) && f.path !== HELPER).map((f) => f.path);
    for (const path of [
      "lib/storage/fileStream.ts",
      "app/api/org/logo/[size]/route.ts",
      "lib/fhir/jobs/exportFile.ts",
      "lib/fhir/api/bulk/handlers.ts",
      "app/api/admin/POST/backups/[id]/download-encrypted/route.ts",
    ]) {
      expect(callers).toContain(path);
    }
  });
});
