// packages/shared/src/i18n/storedValues.guard.test.ts
//
// Holds the rule that a translated text is only ever shown (docs/features/languages,
// contract.md → How a string is marked): the stored value, the key, the text that is sent or
// compared stays English, and a label function draws the translated word.
//
// Why a test: every other test runs in English, where `t("Pre-Op / Cleared")` gives back the
// stored value itself. A hand mark on a stored value therefore passes every one of them and
// starts saving and comparing Arabic or German text the day a translation is loaded.
//
// The scan (packages/shared/i18n-tools/storedValues.cjs) reads the web app, the phone app and
// the shared package as source, with the TypeScript parser, and follows what `t()`,
// `plural()` and the label functions give back, and what `msg()` marks:
//
//   module-scope   t() runs when the file loads: `const CLEARED_STATUS = t("Pre-Op / Cleared")`
//   compared       `status === t("Active")`, a `case`, a list of translated words searched
//   key            `counts[t("Active")]`, `{ [t("Active")]: 1 }`, the key of a Map or Set
//   attribute      `value=`, `name=`, `id=`, `key=`, `href=` … of an element
//   stored-key     `{ status: t("Active") }`, `{ value: msg("Active") }`
//   sent           the text, or an object that holds it, reaches fetch, JSON.stringify,
//                  insert, update…, save…, a router, a form's onChange
//   stored-list    `["Pre-Op / Not Cleared", msg("Pre-Op / Cleared")]`
//   unknown        a prop or a call nobody has judged (translated text only)
//
// It follows a text through `?:`, `||`, `??`, `+`, templates, `.trim()`-like calls, a variable
// of the same function, a parameter of a function in the same file, and a function that
// returns it (by name, into the files that import it).
//
// What it cannot see:
//   - a text returned inside an object or a list (`shownKindCopy(kind).title`), and then used
//     as a value by the caller;
//   - a text handed to another component as a prop: the prop's name is judged, not what the
//     component does with it. A prop that is not on the read list is a finding, so each new
//     prop name is looked at once;
//   - a text kept in state, a context or a store and used later; a setter that is not known
//     for shown text (`setStatus`) is a finding, a known one (`setError`) is trusted;
//   - a property under a name that is not on the stored list (`{ diagnosis: t("…") }`), unless
//     the object reaches a sending call in the same function;
//   - a sending call under a name that is not on the lists in storedValues.cjs;
//   - what the build-time marker marks: it has its own rules for the same thing
//     (contract.md → The marker), and its marks are not in the source;
//   - `t(stored)` drawn on screen is right and is not reported; whether the English of the
//     stored value is the right message is the label tests' job.
import { describe, expect, test } from "bun:test";
import { join } from "path";
/* eslint-disable @typescript-eslint/no-require-imports */
const storedValues = require("../../i18n-tools/storedValues.cjs");
/* eslint-enable @typescript-eslint/no-require-imports */

type Finding = { file?: string; line: number; rule: string; what: string };
const scanText: (source: string, rel?: string, shared?: { labelFns?: string[]; descriptors?: string[] }) => Finding[] = storedValues.scanText;
const scanRepo: (root: string) => { findings: Finding[]; files: number; labelFns: string[]; descriptors: string[] } = storedValues.scanRepo;

const ROOT = process.env.I18N_ROOT || join(import.meta.dir, "..", "..", "..", "..");

/**
 * Places that break the rule on purpose, by file: how many, and why. A new one fails the
 * test; so does fixing one without taking it out here.
 */
const KNOWN: Record<string, { count: number; why: string }> = {
  "packages/shared/src/anesthesia/webAssessment.ts": {
    count: 7,
    why: "assessmentLines() gives pairs of { label, value } that are both drawn: `value` is the line beside the label, not a stored field. The stored assessment is not touched.",
  },
};

const HEAD = `import { t, msg, plural } from "@firstline/shared/i18n";\nimport { shown } from "@/lib/i18n/labels";\n`;
const LABELS = { labelFns: ["apps/web/lib/i18n/labels#shown"] };
/** The rules found in a piece of code that stands inside a component. */
const inside = (code: string) => scanText(`${HEAD}export function View(p: any) {\n${code}\n}`, "apps/web/components/sample.tsx", LABELS).map((f) => f.rule);
/** The rules found in a piece of code at the top of a file. */
const atTop = (code: string) => scanText(`${HEAD}${code}`, "apps/web/components/sample.tsx", LABELS).map((f) => f.rule);

describe("a translated text used as a value is found", () => {
  test("translated when the file loads", () => {
    expect(atTop(`export const CLEARED_STATUS = t("Pre-Op / Cleared");`)).toEqual(["module-scope"]);
    expect(atTop(`export const VALUES = ["Pre-Op / Not Cleared", t("Pre-Op / Cleared")] as const;`)).toEqual(["module-scope"]);
    expect(atTop(`export const ROUTES = { iv: shown("IV") };`)).toEqual(["module-scope"]);
  });

  test("a marked text among stored values, or used as one", () => {
    expect(atTop(`export const VALUES = ["Pre-Op / Not Cleared", msg("Pre-Op / Cleared")] as const;`)).toEqual(["stored-list"]);
    expect(atTop(`const CLEARED = msg("Pre-Op / Cleared");\nexport const isCleared = (s: unknown) => s === CLEARED;`)).toEqual(["compared"]);
    expect(atTop(`export const OPTIONS = [{ value: msg("Routine"), label: msg("Routine") }];`)).toEqual(["stored-key"]);
    expect(atTop(`const WORDS = [msg("Active"), msg("All")];\nexport const has = (s: any) => WORDS.includes(s);`)).toEqual(["compared"]);
  });

  test("the value of a form control", () => {
    expect(inside(`return <SelectItem value={t("Routine")}>{t("Routine")}</SelectItem>;`)).toEqual(["attribute"]);
    expect(inside(`return <option value={shown(p.priority)}>{shown(p.priority)}</option>;`)).toEqual(["attribute"]);
    expect(inside(`return <input name={t("Dose")} />;`)).toEqual(["attribute"]);
    expect(inside(`return <li key={t("Dose")} />;`)).toEqual(["attribute"]);
    expect(inside(`const options = p.list.map((s: string) => ({ value: t(s), label: t(s) }));\nreturn options;`)).toEqual(["stored-key"]);
  });

  test("compared", () => {
    expect(inside(`return p.list.filter((x: any) => x.status === t("Active"));`)).toEqual(["compared"]);
    expect(inside(`const word = t("Active");\nreturn p.list.filter((x: any) => x.status !== word);`)).toEqual(["compared"]);
    expect(inside(`return p.list.filter((x: any) => [t("Active"), t("All")].includes(x.status));`)).toEqual(["compared"]);
    expect(inside(`const words = [t("Active"), t("All")];\nreturn words.indexOf(p.status);`)).toEqual(["compared"]);
    expect(inside(`return p.statuses.includes(shown(p.status));`)).toEqual(["compared"]);
    expect(inside(`switch (p.status) { case t("Active"): return 1; default: return 0; }`)).toEqual(["compared"]);
  });

  test("used as a key", () => {
    expect(inside(`return p.counts[t("Active")];`)).toEqual(["key"]);
    expect(inside(`return { [t("Active")]: 1 };`)).toEqual(["key"]);
    expect(inside(`return p.byStatus.get(shown(p.status));`)).toEqual(["key"]);
    expect(inside(`p.seen.add(t("Active"));`)).toEqual(["key"]);
  });

  test("sent or saved", () => {
    expect(inside(`return fetch("/api/x", { method: "POST", body: JSON.stringify({ note: t("Cleared") }) });`)).toEqual(["sent"]);
    expect(inside(`return fetch("/api/x", { method: "POST", body: JSON.stringify({ status: t("Cleared") }) });`)).toEqual(["stored-key"]);
    expect(inside(`const payload = { note: shown(p.status) };\nreturn fetch("/api/x", { method: "POST", body: JSON.stringify(payload) });`)).toEqual(["sent"]);
    expect(inside(`return p.updatePatientStatus(p.id, t("Cleared"));`)).toEqual(["sent"]);
    expect(inside(`p.router.push("/patients?status=" + t("Active"));`)).toEqual(["sent"]);
    expect(inside(`return <Select onValueChange={() => p.onChange(t("Active"))} />;`)).toEqual(["sent"]);
    expect(inside(`return p.db.insert(p.table).values({ comment: t("Cleared") });`)).toEqual(["sent"]);
    // through a function of the same file
    expect(atTop(`const save = (note: string) => fetch("/api/x", { method: "POST", body: JSON.stringify({ note }) });\nexport const go = () => save(t("Cleared"));`)).toEqual(["sent"]);
  });

  test("a place nobody judged", () => {
    expect(inside(`p.setStatus(t("Cleared"));`)).toEqual(["unknown"]);
    expect(inside(`return <Chip tone={t("Cleared")} />;`)).toEqual(["unknown"]);
    expect(inside(`return p.build(t("Cleared"));`)).toEqual(["unknown"]);
  });
});

describe("a translated text that is shown is left alone", () => {
  test("drawn, read aloud, put in a message", () => {
    expect(inside(`return <p title={t("Dose")} aria-label={t("Dose")}>{t("Dose")}</p>;`)).toEqual([]);
    expect(inside(`return <p>{p.ok ? t("Yes") : t("No")} {p.note || t("None")}</p>;`)).toEqual([]);
    expect(inside(`return <p>{t("Status: {status}", { status: shown(p.status) })}</p>;`)).toEqual([]);
    expect(inside(`return <p>{plural(p.n, { one: "# dose", other: "# doses" })}</p>;`)).toEqual([]);
    expect(inside(`p.toast.error(t("Could not save"));\np.setError(t("Could not save"));`)).toEqual([]);
    expect(inside(`const line = [t("Dose"), p.dose].filter(Boolean).join(" · ");\nreturn <p>{line}</p>;`)).toEqual([]);
    expect(inside(`return \`\${t("Dose")}: \${p.dose}\`;`)).toEqual([]);
    expect(atTop(`const row = (text: string) => ({ text });\nexport const rows = () => [row(t("Dose"))];`)).toEqual([]);
  });

  test("shapes the phone uses for shown text", () => {
    expect(inside(`p.depsRef.current.notify(t("Could not save"), p.failure);`)).toEqual([]);
    expect(inside(`p.undo.removedLocally(p.id, p.patientId, t("the visit of {day}", { day: p.day }));`)).toEqual([]);
    expect(inside(`return <ReadOnlyField fieldLabel={t("City")} value={p.city || t("N/A")} />;`)).toEqual([]);
    // a control that can be typed in or chosen from is still found
    expect(inside(`return <TextField value={p.city || t("N/A")} />;`)).toEqual(["attribute"]);
  });

  test("a field's label handed to the typed-number readers, which only put it in a sentence", () => {
    expect(inside(`return p.readMeasureEntry(p.entry, shown("Weight"), p.reader);`)).toEqual([]);
    expect(inside(`return typedNumberHelp(shown(p.label), p.reader);`)).toEqual([]);
  });

  test("the stored value next to its word", () => {
    expect(inside(`return <SelectItem value={p.priority}>{shown(p.priority)}</SelectItem>;`)).toEqual([]);
    expect(inside(`const options = p.list.map((s: string) => ({ value: s, label: t(s) }));\nreturn options;`)).toEqual([]);
    expect(inside(`return p.list.filter((x: any) => shown(x.status).toLowerCase().includes(p.query));`)).toEqual([]);
    expect(inside(`return p.list.sort((a: any, b: any) => shown(a.status).localeCompare(shown(b.status)));`)).toEqual([]);
    expect(inside(`return fetch("/api/x", { method: "POST", body: JSON.stringify({ status: p.status }) }).catch(() => p.setError(t("Could not save")));`)).toEqual([]);
  });

  test("marked texts kept in a list and shown later", () => {
    expect(atTop(`export const TABS = [{ value: "active", label: msg("Active") }, { value: "all", label: msg("All") }];`)).toEqual([]);
    expect(atTop(`const MARKED = [msg("Active"), msg("All")];\nexport const KEYS = new Set(MARKED.map((m) => m.message));`)).toEqual([]);
    expect(atTop(`const EMPTY = msg("Nothing recorded.");\nexport const emptyLine = () => t(EMPTY);`)).toEqual([]);
  });

  test("a function that returns translated text is followed into the file that calls it", () => {
    const helper = `import { t } from "@firstline/shared/i18n";\nexport const routeWord = (r: string) => t(r);`;
    expect(scanText(helper, "apps/web/lib/words.ts")).toEqual([]);
    const caller = `import { routeWord } from "@/lib/words";\nexport const same = (a: string, b: string) => a === routeWord(b);`;
    expect(scanText(caller, "apps/web/components/x.ts").map((f) => f.rule)).toEqual([]);
    expect(scanText(caller, "apps/web/components/x.ts", { labelFns: ["apps/web/lib/words#routeWord"] }).map((f) => f.rule)).toEqual(["compared"]);
  });

  test("another function called t is not the facade's", () => {
    const code = `import { useTexts } from "./texts";\nexport function V(p: any) { const t = useTexts(); return <option value={t("x")} />; }`;
    expect(scanText(code, "apps/web/components/sample.tsx")).toEqual([]);
  });
});

describe("the apps and the shared package", () => {
  const result = scanRepo(ROOT);

  test("the scan reads the files that hold hand marks", () => {
    expect(result.files).toBeGreaterThan(50);
    expect(result.labelFns).toContain("apps/web/lib/i18n/labels#shown");
  });

  test("no translated text is stored, sent, compared or used as a key", () => {
    const perFile: Record<string, string[]> = {};
    for (const f of result.findings) (perFile[f.file as string] ??= []).push(`${f.line} [${f.rule}] ${f.what}`);
    const news = Object.fromEntries(Object.entries(perFile).filter(([file, list]) => list.length > (KNOWN[file]?.count ?? 0)));
    // A finding here: keep the stored value as it is and draw its word with a label function
    // (apps/web/lib/i18n/labels.ts is the pattern). The top of this file says what each rule means.
    expect(news).toEqual({});
    const counts = Object.fromEntries(Object.entries(perFile).map(([file, list]) => [file, list.length]));
    expect(counts).toEqual(Object.fromEntries(Object.entries(KNOWN).map(([file, k]) => [file, k.count])));
  });
});
