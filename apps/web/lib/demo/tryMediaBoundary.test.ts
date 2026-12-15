// apps/web/lib/demo/tryMediaBoundary.test.ts
//
// The routes that take a patient photo or a voice note from the web app are
// named in two files only, and in both every request sits behind the demo
// refusal. A new screen that posts to one of them from somewhere else fails
// here until it goes through those files (docs/features/demo-mode-plan.md,
// D10 and D11).

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";

const webRoot = join(import.meta.dir, "..", "..");

/** Client code: everything but the server's own routes and the tests. */
const CLIENT_DIRS = ["app", "components", "lib", "utils", "hooks", "stores"];

/** A request address built for one patient or one chat, ending in a file route. */
const FILE_ROUTE =
  /(?:telegram-thread|api\/patient)\/\$\{[^}]*\}\/(?:upload-photo|upload-audio|send-photo|send-audio)/;

const SENDERS = [
  "components/patient-chart/media-gallery/chartPhotoCapture.ts",
  "components/patient-chart/telegram-messages/view-model/chatMediaSend.ts",
];

function sourceFiles(dir: string, out: string[] = []): string[] {
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch {
    return out;
  }
  for (const name of names) {
    if (name === "node_modules" || name === ".next") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      // The server's routes are not client code.
      if (relative(webRoot, path) === join("app", "api")) continue;
      sourceFiles(path, out);
    } else if (/\.(ts|tsx)$/.test(name) && !/\.test\.ts$/.test(name)) {
      out.push(path);
    }
  }
  return out;
}

describe("where a patient photo or a voice note can be sent from", () => {
  test("only the two sender files name those routes", () => {
    const found = CLIENT_DIRS.flatMap((dir) => sourceFiles(join(webRoot, dir)))
      .filter((path) => FILE_ROUTE.test(readFileSync(path, "utf8")))
      .map((path) => relative(webRoot, path))
      .sort();
    expect(found).toEqual([...SENDERS].sort());
  });

  test("in those files every request comes after the demo refusal, in the same function", () => {
    for (const file of SENDERS) {
      const source = readFileSync(join(webRoot, file), "utf8");
      const fetches = [...source.matchAll(/\bfetch\(/g)].map((m) => m.index ?? 0);
      expect(fetches.length).toBeGreaterThan(0);
      for (const at of fetches) {
        const before = source.slice(0, at);
        const functionStart = before.lastIndexOf("export async function");
        const refusal = before.lastIndexOf("refuseUploadInDemo(");
        expect(functionStart).toBeGreaterThan(-1);
        // The nearest refusal is inside the function that makes the request.
        expect(refusal).toBeGreaterThan(functionStart);
      }
    }
  });
});
