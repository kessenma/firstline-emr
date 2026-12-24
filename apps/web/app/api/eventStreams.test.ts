// Every route that answers with an event stream states its character set in the
// content type. The routes are found by reading the source, so a stream added
// later is held to the same rule.

import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function streamRoutes(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) streamRoutes(path, out);
    else if (/^route\.(ts|js)$/.test(name) && readFileSync(path, "utf8").includes("text/event-stream")) {
      out.push(path.slice(import.meta.dir.length + 1));
    }
  }
  return out;
}

describe("event streams", () => {
  const routes = streamRoutes(import.meta.dir);

  test("the patient list's and a Telegram thread's streams are among the routes found", () => {
    expect(routes).toContain("patient/realtime/route.ts");
    expect(routes).toContain("telegram-thread/realtime/route.ts");
  });

  test("each states UTF-8 in its content type", () => {
    for (const f of routes) {
      const source = readFileSync(join(import.meta.dir, f), "utf8");
      const stated = source.match(/text\/event-stream[^"'`]*/g) ?? [];
      expect(stated.length).toBeGreaterThan(0);
      for (const value of stated) expect(`${f}: ${value}`).toBe(`${f}: text/event-stream; charset=utf-8`);
    }
  });
});
