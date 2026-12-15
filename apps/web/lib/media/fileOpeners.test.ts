// apps/web/lib/media/fileOpeners.test.ts
//
// Stored files open through the app's own viewers: PDFs in PdfViewer (via
// MediaViewer or directly), which frames them from Firstline's origin. No
// screen opens a signed storage URL in a tab of its own or frames a file itself.

import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const WEB = join(import.meta.dir, "..", "..");
const ROOTS = ["app", "components", "hooks", "lib"];
const SKIP_DIRS = new Set(["node_modules", ".next", "api"]);

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      out.push(...sourceFiles(join(dir, entry.name)));
    } else if (/\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(join(dir, entry.name));
    }
  }
  return out;
}

const files = ROOTS.flatMap((root) => sourceFiles(join(WEB, root))).map((path) => ({
  path: relative(WEB, path),
  text: readFileSync(path, "utf8"),
}));

describe("web file openers", () => {
  test("only PdfViewer frames files", () => {
    // Analytics frames its dashboards, not stored files.
    const allowed = new Set([
      "components/ui/pdfViewer.tsx",
      "components/adminDashboard/sections/analytics/AnalyticsView.tsx",
    ]);
    const framing = files.filter((f) => /<iframe\b/.test(f.text)).map((f) => f.path);
    expect(framing.filter((p) => !allowed.has(p))).toEqual([]);
  });

  test("no screen opens a signed storage URL directly", () => {
    const opener = /(window\.open\(|href=\{|\.href\s*=)[^)\n}]*signedUrl/i;
    const hits = files.flatMap((f) =>
      f.text
        .split("\n")
        .map((line, i) => ({ line, at: `${f.path}:${i + 1}` }))
        .filter(({ line }) => opener.test(line))
        .map(({ at }) => at),
    );
    expect(hits).toEqual([]);
  });

  test("the mission sheet opens its files in the shared viewer", () => {
    const sheet = files.find((f) => f.path === "components/user-profile/MissionInfoSheet.tsx");
    expect(sheet).toBeDefined();
    expect(sheet!.text.includes("<MediaViewer")).toBe(true);
    expect(sheet!.text.includes("window.open")).toBe(false);
  });
});
