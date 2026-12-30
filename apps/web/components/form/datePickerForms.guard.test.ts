// Every form with the shared date field names itself (`form=`), so the admin's month names
// setting reaches it (open-prs board PR-Q20; docs/features/date-entry/month-name-sets.md). A new
// form using the field fails here until it is added to DATE_FORMS and passes its id.
import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync, statSync } from "fs";
import { join, relative } from "path";
import { DATE_FORMS } from "@firstline/shared/patient-utils";

const WEB = join(import.meta.dir, "../..");
const SKIP = new Set(["node_modules", ".next", "public", ".turbo"]);

function tsxFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) tsxFiles(path, out);
    else if (name.endsWith(".tsx")) out.push(path);
  }
  return out;
}

/** Each `<DatePickerFormField ... />` in the app: its file and the form it names. */
const uses = tsxFiles(WEB).flatMap((path) => {
  const text = readFileSync(path, "utf8");
  return [...text.matchAll(/<DatePickerFormField\b([\s\S]*?)\/>/g)].map((m) => ({
    file: relative(WEB, path),
    form: /\bform="([^"]+)"/.exec(m[1])?.[1] ?? null,
  }));
});

describe("forms with the date field", () => {
  test("the field is found where it is used", () => {
    expect(uses.length).toBeGreaterThanOrEqual(DATE_FORMS.length);
  });

  test("every use names a known form", () => {
    const wrong = uses.filter((u) => !u.form || !(DATE_FORMS as readonly string[]).includes(u.form));
    expect(wrong).toEqual([]);
  });

  test("every form id is used somewhere", () => {
    const used = new Set(uses.map((u) => u.form));
    expect(DATE_FORMS.filter((f) => !used.has(f))).toEqual([]);
  });
});
