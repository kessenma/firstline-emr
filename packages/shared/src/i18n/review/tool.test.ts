// The translation tool (packages/shared/i18n-tools/cli.cjs) on a small made-up repository:
// what `extract` lists, what a review file must survive on its way through a spreadsheet,
// and what `import` and `check` refuse. Plan: docs/features/languages/contract.md → The tool.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { createI18n, messageKey, pluralMessage } from "../index";
/* eslint-disable @typescript-eslint/no-require-imports */
const repo = require("../../../i18n-tools/repo.cjs");
const csv = require("../../../i18n-tools/csv.cjs");
const rowsLib = require("../../../i18n-tools/rows.cjs");
const sources = require("../../../i18n-tools/sources.cjs");
const returned = require("../../../i18n-tools/returned.cjs");
const glossaryLib = require("../../../i18n-tools/glossary.cjs");
const classify = require("../../../i18n-tools/classify.cjs");
const tables = require("../../../i18n-tools/tables.cjs");
const english = require("../../../i18n-tools/english.cjs");
const { checkAll } = require("../../../i18n-tools/checks.cjs");
const marker = require("../../../i18n-tools/automark.cjs");
/* eslint-enable @typescript-eslint/no-require-imports */

type Row = Record<string, string>;
let root = "";
const put = (rel: string, text: string) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), text);
};
const DOSE_CARD = "apps/web/components/patient-chart/Medications/DoseCard.tsx";
const doseCard = (extra = "") => `export function DoseCard({ dose, unit, count, name }: any) {
  return (
    <div>
      <h2>Give the dose</h2>
      <p>Give {dose} {unit} now</p>
      <p>Send the code in Telegram</p>
      <p>Use 5 mg of Ketamine in the morning</p>
      <p>Hello {name}, welcome</p>
      <button title="Save changes">Save</button>
      <span>iOS</span>
      <p>- tap the pencil to edit</p>${extra}
    </div>
  );
}
`;
const GLOSSARY = [
  "term_en,ar,de,never_translate,part,note,status",
  "Patient,المريض,Patientin/Patient,,noun,The person treated.,machine",
  "Save,حفظ,Speichern,,button,Stores what was typed.,machine",
  "Dose,الجرعة,Dosis,,noun,How much of a medicine. Safety.,machine",
  "Order,طلب,Anordnen,,verb: medication,To order a medicine.,machine",
  "Order,الترتيب,Reihenfolge,,noun: sequence,The order of a list.,machine",
  "mg,,,yes,unit,Unit.,machine",
  "in,,,yes,unit,Unit (inch).,machine",
  "Telegram,,,yes,name,The messaging app.,machine",
];

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "i18n-tool-"));
  put("apps/web/package.json", "{}");
  put("apps/mobile/package.json", "{}");
  put(DOSE_CARD, doseCard());
  put("apps/web/components/adminDashboard/sections/powersync/Panel.tsx", `export function Panel() {\n  return <p>Restart the sync service</p>;\n}\n`);
  put("apps/web/components/adminDashboard/Users.tsx", `export function Users() {\n  return <p>Delete this user</p>;\n}\n`);
  put("apps/mobile/src/screens/Home.tsx", `export function Home() {\n  return <Text>Save</Text>;\n}\n`);
  put("apps/mobile/App.tsx", `export function App() {\n  return <Text>Welcome back</Text>;\n}\n`);
  put("apps/web/components/Thing.test.tsx", `export function T() {\n  return <p>Only in a test</p>;\n}\n`);
  put(
    "apps/web/utils/telegram/registrationLinkMessage.ts",
    `export const messages = {\n  [Languages.ENGLISH]: "Welcome to {org}, open Telegram to go on.",\n  [Languages.ARABIC]: "مرحبًا بكم في {org}، افتح تيليجرام للمتابعة.",\n  [Languages.FARSI]: "خوش آمدید",\n};\n`,
  );
  // A table text as the real ones are: a line break in front, and a letter whose marks are not in composed order.
  put(
    "apps/web/utils/telegram/sendPatientDeletionMessage.ts",
    `export const deletionMessages = {\n  [Languages.ENGLISH]: "\\nYour data was removed from {org}.",\n  [Languages.ARABIC]: "\\nتمت إزالة بياناتك من {org}. يُقد\u0651\u0650م",\n};\n`,
  );
  put(
    "packages/shared/src/labels.ts",
    `import { msg, plural } from "./i18n";\nexport const VERB = msg("Order", { context: "verb" });\nexport const NOUN = msg("Order", { context: "noun" });\nexport function waiting(n: number) {\n  return plural(n, { one: "# patient is waiting", other: "# patients are waiting" });\n}\n`,
  );
  put("packages/shared/src/anesthesia/catalog.ts", `const drug = (k: string, n: string) => n;\nexport const DRUGS = [drug('ketamine', 'Ketamine'), drug('abx', 'Antibiotic')];\n`);
  put("packages/shared/src/i18n/glossary.csv", "\ufeff" + GLOSSARY.join("\n") + "\n");
  repo.extract(root);
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const rowsOf = (lang: string): Row[] => repo.load(root).review[lang].rows;
const rowOf = (lang: string, text: string, form = ""): Row => {
  const found = rowsOf(lang).find((r) => r.english === text && r.form === form);
  if (!found) throw new Error(`no ${lang} row for "${text}" ${form}`);
  return found;
};
const fileOf = (rel: string) => readFileSync(join(root, rel), "utf8");
/** The rows of the file that would be sent out, as a spreadsheet shows them. */
const sent = (lang: string, opts: object = {}): Row[] => csv.readTable(repo.exportRows(root, lang, opts).text).rows.map(({ __line, ...r }: Row) => r);
const edit = (rows: Row[], text: string, change: Row, form = ""): Row[] => {
  const hit = rows.find((r) => r.english === text && r.form === form);
  if (!hit) throw new Error(`no row "${text}"`);
  Object.assign(hit, change);
  return rows;
};
interface Shape {
  delimiter?: string;
  quoteAll?: boolean;
  eol?: string;
  bom?: boolean;
  columns?: string[];
  utf16?: boolean;
  tail?: string;
}
/** A review file as some spreadsheet would save it. */
function saveAs(rows: Row[], shape: Shape = {}): Buffer {
  const d = shape.delimiter ?? ",";
  const columns = shape.columns ?? csv.COLUMNS;
  const cell = (value: string) => {
    const s = csv.toCell(value ?? "");
    return shape.quoteAll || s.includes(d) || /["\n]|^\s|\s$/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const lines = [columns.join(d), ...rows.map((r) => columns.map((c: string) => cell(r[c])).join(d) + (shape.tail ?? ""))];
  const text = lines.join(shape.eol ?? "\n") + (shape.eol ?? "\n");
  if (shape.utf16) return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, "utf16le")]);
  return Buffer.from((shape.bom === false ? "" : "\ufeff") + text, "utf8");
}
/** What an import would write, without writing it. */
const dry = (lang: string, bytes: Buffer, opts: object = {}) => repo.importReturned(root, lang, bytes, { today: "2026-12-24", dryRun: true, ...opts });
const reviewAfter = (lang: string, bytes: Buffer, opts: object = {}): string => dry(lang, bytes, opts).rendered[repo.files.review(lang)];
const REVIEWED = { status: "reviewed", reviewer: "A. B.", reviewed_on: "2026-12-23" };

describe("extract", () => {
  test("lists what the marker finds, the hand marks and the patient tables; tests are left out", () => {
    const texts = repo.load(root).entries.map((e: { message: string }) => e.message);
    for (const t of ["Give the dose", "Give {dose} {unit} now", "Save changes", "Save", "Welcome back", "Restart the sync service", "Welcome to {org}, open Telegram to go on.", "Order"]) expect(texts).toContain(t);
    expect(texts).toContain(pluralMessage({ one: "# patient is waiting", other: "# patients are waiting" }));
    expect(texts).not.toContain("Only in a test");
    expect(texts.filter((t: string) => t === "Order")).toHaveLength(2); // one per meaning
    expect(texts.filter((t: string) => t === "Save")).toHaveLength(1); // web and phone share the row
  });

  test("the list is sorted, one JSON line per text, and a second run changes nothing", () => {
    const lines = fileOf(sources.SOURCE_FILE).trim().split("\n");
    const keys = lines.map((l) => sources.keyOfEntry(JSON.parse(l)));
    expect(keys).toEqual([...keys].sort());
    expect(repo.extract(root).written).toEqual([]);
  });

  test("the tool's key is the facade's key", () => {
    expect(sources.messageKey("Order", "verb")).toBe(messageKey("Order", "verb"));
    expect(sources.messageKey("Save")).toBe(messageKey("Save"));
    expect(marker.pluralMessage({ one: "a", other: "b" })).toBe(pluralMessage({ one: "a", other: "b" }));
  });

  test("a text with nothing to translate gets no row", () => {
    const ios = repo.load(root).entries.find((e: { message: string }) => e.message === "iOS");
    expect(ios.skip).toBe("product or technical name");
    expect(rowsOf("ar").some((r) => r.english === "iOS")).toBe(false);
  });

  test("audience: the most exposed place wins; safety by place and by words", () => {
    expect(rowOf("ar", "Welcome to {org}, open Telegram to go on.").audience).toBe("patient");
    expect(rowOf("ar", "Restart the sync service").audience).toBe("it");
    expect(rowOf("ar", "Delete this user")).toMatchObject({ audience: "admin", safety: "yes" });
    expect(rowOf("ar", "Give the dose")).toMatchObject({ audience: "clinical", safety: "yes" });
    expect(rowOf("ar", "Welcome back")).toMatchObject({ audience: "clinical", safety: "" });
    expect(classify.audienceOf(["apps/web/components/adminDashboard/X.tsx", "apps/web/components/rxQrCode/Y.tsx"])).toBe("patient");
    expect(classify.safetyReasons("Too many attempts. Try again later.", ["apps/web/components/nav/X.tsx"])).toEqual(["sign-in"]);
    expect(classify.safetyReasons("Sort by name", ["apps/web/components/nav/X.tsx"])).toEqual([]);
  });

  test("rows are ordered safety first, then patient, clinical, admin, it", () => {
    const rank = (r: Row) => (r.safety === "yes" ? 0 : 10) + classify.AUDIENCES.indexOf(r.audience);
    const ranks = rowsOf("de").map(rank);
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
  });

  test("context for the reviewer: the place in words, the values, what must stay", () => {
    const dose = rowOf("de", "Give {dose} {unit} now");
    expect(dose.where).toBe(`Web \u203a Patient chart \u203a Medications \u203a Dose card \u2014 ${DOSE_CARD}`);
    const note = rowsLib.noteCell(dose.generated, dose.remark);
    expect(note).toContain("{dose} e.g. 1.5");
    expect(note).toContain("{unit} e.g. mg");
    expect(note).toContain("Safety: dose, medication");
    // A glossary term whose note says Safety makes a text a safety text ("Dose"); a value's name does not.
    expect(rowOf("de", "Give the dose").generated).toBe("Safety: dose, key term, medication.");
    expect(rowsLib.noteCell(rowOf("de", "Order").generated, "")).toMatch(/^Meaning: (noun|verb)\./);
    const out = sent("de").find((r) => r.english === "Give the dose")!;
    expect(out.where).toContain('next to: "Give {dose} {unit} now"');
    expect(out.note).toContain("Glossary: Dose = Dosis");
  });

  test("the patient tables: the text in use today is shown, and taken as a draft only when asked", () => {
    const welcome = rowOf("ar", "Welcome to {org}, open Telegram to go on.");
    expect(welcome).toMatchObject({ status: "new", translation: "" });
    expect(welcome.generated).toContain('Patients see this today as: "مرحبًا بكم في {org}، افتح تيليجرام للمتابعة."');
    const state = repo.load(root);
    const taken = rowsLib.syncRows("ar", state.entries, state.review.ar.rows, [], state.glossary, { takeTableTexts: true });
    expect(taken.rows.find((r: Row) => r.id === welcome.id)).toMatchObject({ status: "machine", translation: "مرحبًا بكم في {org}، افتح تيليجرام للمتابعة." });
    expect(taken.stats.fromTables).toBe(2);
  });

  test("a table text taken as a draft is stored clean, so sending it out and taking it back changes nothing", () => {
    const state = repo.load(root);
    const taken = rowsLib.syncRows("ar", state.entries, state.review.ar.rows, [], state.glossary, { takeTableTexts: true });
    const removed = taken.rows.find((r: Row) => r.english === "\nYour data was removed from {org}.");
    expect(removed.translation).toBe("تمت إزالة بياناتك من {org}. يُقد\u0650\u0651م");
    const back = returned.importFile("ar", Buffer.from(rowsLib.serializeRows(taken.rows), "utf8"), { rows: taken.rows, gone: [] }, state.entries, state.glossary, { today: "2026-12-24" });
    expect(back.report).toMatchObject({ applied: [], refused: [], unchanged: taken.rows.length });
    expect(rowsLib.serializeRows(back.rows)).toBe(rowsLib.serializeRows(taken.rows));
    // The catalog would not hold it (a table text), but space at the ends of the English is kept for texts it does hold.
    expect(rowsLib.validate("ar", state.entries.find((e: { message: string }) => e.message === removed.english), removed, removed.translation, rowsLib.tools(state.glossary)).errors).toEqual([]);
  });

  test("the table reader: language above or below the text, functions, other languages left out", () => {
    const read = tables.readTableFile(
      `export const a = { title: { English: "Close", Arabic: "إغلاق", French: "Fermer" } };
       export const b: Record<string, any> = { [Languages.ENGLISH]: { hi: (dr: string) => \`Hello, I am Dr. \${dr}.\`, list: ["One thing", "Two things"] }, [Languages.ARABIC]: { hi: (dr: string) => \`مرحباً، أنا الدكتور \${dr}.\`, list: ["شيء", "شيئان"] } };
       export const names = { english: "English", arabic: "العربية" };
       export const codes = { [Languages.ENGLISH]: "english", [Languages.ARABIC]: "arabic" };
       export const odd = { en: { x: cond ? "A" : "B" } };`,
      "/x/table.ts",
    );
    expect(read.texts.map((t: { en: string; ar?: string }) => [t.en, t.ar])).toEqual([["Close", "إغلاق"], ["Hello, I am Dr. {dr}.", "مرحباً، أنا الدكتور {dr}."], ["One thing", "شيء"], ["Two things", "شيئان"]]);
    expect(read.unread).toBe(1);
  });
});

describe("the ratchet (plan D6)", () => {
  test("a new English text in the code makes the list stale until extract is rerun", () => {
    expect(repo.freshness(root).stale).toBe(false);
    put(DOSE_CARD, doseCard("\n      <p>Stop the infusion</p>"));
    const stale = repo.freshness(root);
    expect(stale.stale).toBe(true);
    expect(stale.added.map((e: { message: string }) => e.message)).toEqual(["Stop the infusion"]);
    put(DOSE_CARD, doseCard());
    expect(repo.freshness(root).stale).toBe(false);
  });

  test("a text that only moved to another line is not stale", () => {
    put(DOSE_CARD, "// a comment that moves every line down\n" + doseCard());
    const moved = repo.freshness(root);
    expect(moved.stale).toBe(false);
    expect(moved.moved).toBeGreaterThan(0);
    put(DOSE_CARD, doseCard());
  });

  test("a removed text and a text classed differently are stale too", () => {
    const before = repo.load(root).entries;
    const fewer = before.filter((e: { message: string }) => e.message !== "Save");
    expect(sources.staleness(before, fewer).removed).toHaveLength(1);
    const moved = before.map((e: { message: string; audience: string }) => (e.message === "Save" ? { ...e, audience: "patient" } : e));
    expect(sources.staleness(before, moved).changed).toHaveLength(1);
  });
});

describe("round trip through a spreadsheet", () => {
  const twoEdits = (lang = "de") => edit(edit(sent(lang), "Save", { translation: "Speichern", ...REVIEWED }), "Welcome back", { translation: "Willkommen zurück", ...REVIEWED });

  test("export, change two rows, import: only those two rows differ", () => {
    const before = fileOf(repo.files.review("de")).split("\n");
    const result = dry("de", saveAs(twoEdits()));
    expect(result.report.refused).toEqual([]);
    expect(result.report.applied).toHaveLength(2);
    const after = result.rendered[repo.files.review("de")].split("\n");
    expect(after).toHaveLength(before.length);
    const changed = after.filter((line: string, i: number) => line !== before[i]);
    expect(changed).toHaveLength(2);
    expect(changed.join("\n")).toContain("Speichern,");
    expect(changed.join("\n")).toContain(",reviewed,A. B.,2026-12-23,");
    expect(result.rendered[repo.files.review("ar")]).toBe(fileOf(repo.files.review("ar")));
  });

  test("an untouched export imports to the same bytes", () => {
    const result = dry("ar", saveAs(sent("ar")));
    expect(result.report.applied).toEqual([]);
    expect(result.rendered[repo.files.review("ar")]).toBe(fileOf(repo.files.review("ar")));
  });

  const shapes: [string, Shape][] = [
    ["every cell quoted, CRLF, byte order mark (Excel)", { quoteAll: true, eol: "\r\n" }],
    ["no byte order mark", { bom: false }],
    ["semicolons between cells (a German Excel)", { delimiter: ";" }],
    ["tabs and UTF-16 (Excel's Unicode text)", { delimiter: "\t", utf16: true, eol: "\r\n" }],
    ["CR line ends (an old Mac format)", { eol: "\r" }],
    ["an empty column at the end of every row", { tail: "," }],
    ["columns in another order", { columns: [...csv.COLUMNS].reverse() }],
    ["without the columns a reviewer may delete", { columns: ["id", "english", "translation", "status", "reviewer", "reviewed_on"] }],
  ];
  for (const [name, shape] of shapes) {
    test(`saved with ${name}: the same result`, () => {
      const plain = reviewAfter("de", saveAs(twoEdits()));
      expect(plain).not.toBe(fileOf(repo.files.review("de")));
      const result = dry("de", saveAs(twoEdits(), shape));
      expect(result.report.refused).toEqual([]);
      expect(result.rendered[repo.files.review("de")]).toBe(plain);
    });
  }

  test("a sorted sheet, empty lines at the end and a column the reviewer added: the same result", () => {
    const plain = reviewAfter("de", saveAs(twoEdits()));
    const sorted = [...twoEdits()].sort((a, b) => (a.english < b.english ? 1 : -1)).map((r) => ({ ...r, my_comments: r.english === "Save" ? "looks fine" : "" }));
    const bytes = Buffer.concat([saveAs(sorted, { columns: [...csv.COLUMNS, "my_comments"] }), Buffer.from(",,,,,,,,,,,,\n,,,,,,,,,,,,\n\n")]);
    const result = dry("de", bytes);
    expect(result.rendered[repo.files.review("de")]).toBe(plain);
    expect(result.report.unknownColumns).toEqual({ my_comments: 1 });
    expect(returned.describe(result.report, "de").join("\n")).toContain("my_comments (1 cells)");
  });

  test("a deleted row stays as it is in the repository", () => {
    const fewer = twoEdits().filter((r) => r.english !== "Give the dose" && r.english !== "Save");
    const result = dry("de", saveAs(fewer));
    expect(result.report.applied).toHaveLength(1);
    expect(result.report.notInFile).toBe(2);
    expect(result.rendered[repo.files.review("de")]).toContain(rowOf("de", "Give the dose").id + ",");
  });

  test("a row pasted twice: once when both say the same, refused when they differ", () => {
    const rows = twoEdits();
    const save = rows.find((r) => r.english === "Save")!;
    const same = dry("de", saveAs([...rows, { ...save }]));
    expect(same.report.refused).toEqual([]);
    expect(same.rendered[repo.files.review("de")]).toBe(reviewAfter("de", saveAs(twoEdits())));
    const differ = dry("de", saveAs([...rows, { ...save, translation: "Sichern" }]));
    expect(differ.report.refused).toHaveLength(2);
    expect(differ.report.refused[0].reason).toContain("2 times with different content");
    expect(differ.report.applied.map((a: { english: string }) => a.english)).toEqual(["Welcome back"]);
  });

  test("smart quotes and other typed signs stay in the translation; a status typed loosely is read", () => {
    const rows = edit(sent("de"), "Welcome back", { translation: "\u201eWillkommen zur\u00fcck\u201c \u2013 sch\u00f6n, dass Sie da sind\u2026", status: " \u201cReviewed\u201d ", reviewer: "A. B.", reviewed_on: "23.12.2026" });
    const result = dry("de", saveAs(rows));
    expect(result.report.refused).toEqual([]);
    const text = result.rendered[repo.files.review("de")];
    expect(text).toContain("\u201eWillkommen zur\u00fcck\u201c \u2013 sch\u00f6n, dass Sie da sind\u2026");
    expect(text).toContain(",reviewed,A. B.,2026-12-23,");
  });

  test("a status word the tool does not know is refused, not guessed", () => {
    const result = dry("de", saveAs(edit(sent("de"), "Save", { translation: "Speichern", status: "fertig" })));
    expect(result.report.refused[0].reason).toContain('status "fertig" is not understood');
    expect(result.report.applied).toEqual([]);
  });

  test("a line break typed inside a cell is the same as \\n", () => {
    const typed = saveAs(edit(sent("de"), "Welcome back", { translation: "Willkommen\nzurück", ...REVIEWED }));
    expect(typed.toString("utf8")).toContain("Willkommen\\nzurück");
    const real = Buffer.from(typed.toString("utf8").replace("Willkommen\\nzurück", '"Willkommen\r\nzurück"'), "utf8");
    expect(reviewAfter("de", real)).toBe(reviewAfter("de", typed));
  });

  test("a cell that a spreadsheet would read as a formula is written with a space in front and read back", () => {
    const pencil = rowOf("de", "- tap the pencil to edit");
    expect(fileOf(repo.files.review("de"))).toContain(`${pencil.id},clinical,yes," - tap the pencil to edit",`);
    const result = dry("de", saveAs(edit(sent("de"), "- tap the pencil to edit", { translation: "- zum Bearbeiten auf den Stift tippen", ...REVIEWED })));
    expect(result.report.refused).toEqual([]);
    expect(result.report.englishEdited).toEqual([]);
    expect(result.rendered[repo.files.review("de")]).toContain('" - zum Bearbeiten auf den Stift tippen"');
    expect(JSON.parse(result.rendered[repo.files.catalog("de")])["- tap the pencil to edit"]).toBe("- zum Bearbeiten auf den Stift tippen");
  });

  test("what a formula left behind (#NAME?) is refused", () => {
    const result = dry("de", saveAs(edit(sent("de"), "- tap the pencil to edit", { translation: "#NAME?", ...REVIEWED })));
    expect(result.report.refused[0].reason).toContain("spreadsheet error");
  });

  test("a file saved in an old code page is refused whole; question marks for letters are refused", () => {
    const latin = Buffer.from(saveAs(edit(sent("de"), "Welcome back", { translation: "Willkommen zurück", ...REVIEWED })).toString("utf8"), "latin1");
    expect(() => dry("de", latin)).toThrow(/not saved as Unicode/);
    const lost = dry("ar", saveAs(edit(sent("ar"), "Welcome back", { translation: "????? ???", ...REVIEWED })));
    expect(lost.report.refused[0].reason).toContain("only question marks are left");
  });

  test("the review date as spreadsheets rewrite it", () => {
    expect(returned.readDate("2026-12-23")).toBe("2026-12-23");
    expect(returned.readDate("23.12.2026")).toBe("2026-12-23");
    expect(returned.readDate("12/23/2026")).toBe("2026-12-23");
    expect(returned.readDate("23/12/26")).toBe("2026-12-23");
    expect(returned.readDate("23 Dec 2026")).toBe("2026-12-23");
    expect(returned.readDate("Dec 23, 2026")).toBe("2026-12-23");
    expect(returned.readDate("46379")).toBe("2026-12-23");
    expect(returned.readDate("03/04/2027")).toBeNull(); // 3 April or 4 March
    expect(returned.readDate("soon")).toBeNull();
    const result = dry("de", saveAs(edit(sent("de"), "Save", { translation: "Speichern", status: "reviewed", reviewer: "A. B.", reviewed_on: "03/04/2027" })));
    expect(result.report.datesSetToToday).toBe(1);
    expect(result.rendered[repo.files.review("de")]).toContain(",reviewed,A. B.,2026-12-24,");
  });

  test("the reviewer's remark is kept apart from the tool's note, wherever it was typed", () => {
    const rows = sent("de");
    const dose = rows.find((r) => r.english === "Give the dose")!;
    const tool = dose.note;
    const cases = [`${tool} // is this an order or a hint?`, `${tool} is this an order or a hint?`, "is this an order or a hint?"];
    for (const note of cases) {
      const result = dry("de", saveAs(edit(sent("de"), "Give the dose", { status: "question", note })));
      expect(result.rendered[repo.files.review("de")]).toContain('medication. // is this an order or a hint?",question,');
      expect(result.report.questionsWithoutNote).toBe(0);
    }
    // A remark typed in front of the tool's note is kept whole rather than cut.
    const front = dry("de", saveAs(edit(sent("de"), "Give the dose", { status: "question", note: `unsure. ${tool}` })));
    expect(front.rendered[repo.files.review("de")]).toContain("// unsure. ");
  });

  test("a reviewed row needs a name: from the row, or from --reviewer", () => {
    const rows = () => edit(sent("de"), "Save", { translation: "Speichern", status: "reviewed" });
    expect(dry("de", saveAs(rows())).report.refused[0].reason).toContain("nobody is named");
    const named = dry("de", saveAs(rows()), { reviewer: "C. D." });
    expect(named.rendered[repo.files.review("de")]).toContain(",Speichern,");
    expect(named.rendered[repo.files.review("de")]).toContain(",reviewed,C. D.,2026-12-24,");
  });

  test("the Arabic file given as German: every row is refused and nothing changes", () => {
    const result = dry("de", saveAs(edit(sent("ar"), "Save", { translation: "حفظ", ...REVIEWED })));
    expect(result.report.applied).toEqual([]);
    expect(result.report.wrongLanguage).toBe(result.report.fileRows);
    expect(result.report.refused[0].reason).toBe("this row belongs to the Arabic file");
    expect(result.rendered[repo.files.review("de")]).toBe(fileOf(repo.files.review("de")));
  });

  test("a row with a changed id, or with a cell too many, is refused and named", () => {
    const rows = edit(sent("de"), "Save", { translation: "Speichern", ...REVIEWED });
    rows.find((r) => r.english === "Save")!.id = "1.00E+05";
    expect(dry("de", saveAs(rows)).report.refused[0].reason).toContain("unknown id");
    const broken = saveAs(edit(sent("de"), "Save", { translation: "Speichern", ...REVIEWED })).toString("utf8").replace(/^(r\w+,[^\n]*Speichern[^\n]*)$/m, "$1,x,y");
    expect(dry("de", Buffer.from(broken, "utf8")).report.refused[0].reason).toContain("more cells than the header");
  });

  test("an edit without a review mark is kept as a draft and counted", () => {
    const result = dry("de", saveAs(edit(sent("de"), "Save", { translation: "Sichern" })));
    expect(result.report.editedNotMarked).toHaveLength(1);
    expect(result.rendered[repo.files.review("de")]).toContain(",Sichern,");
    expect(result.rendered[repo.files.review("de")]).toMatch(/,Sichern,[^\n]*,machine,,,\n/);
  });

  test("the file without an id column is refused whole", () => {
    expect(() => dry("de", saveAs(sent("de"), { columns: ["english", "translation", "status"] }))).toThrow(/no "id" column/);
  });
});

describe("what a translation must hold", () => {
  const refusal = (lang: string, text: string, translation: string, form = ""): string => {
    const result = dry(lang, saveAs(edit(sent(lang), text, { translation, ...REVIEWED }, form)));
    // A refused row changes nothing in the repository.
    if (result.report.refused.length) expect(result.rendered[repo.files.review(lang)]).toBe(fileOf(repo.files.review(lang)));
    else expect(result.report.applied).toHaveLength(1);
    return result.report.refused.map((r: { reason: string }) => r.reason).join(" | ");
  };

  test("a placeholder dropped, renamed or hidden by an apostrophe", () => {
    expect(refusal("de", "Give {dose} {unit} now", "Jetzt {dose} geben")).toContain("{unit} of the English is missing");
    expect(refusal("de", "Give {dose} {unit} now", "Jetzt {dose} {einheit} geben")).toContain("{einheit} is not in the English");
    expect(refusal("de", "Hello {name}, welcome", "Willkommen, '{name}'")).toContain("an apostrophe right before { hides the value");
    expect(refusal("de", "Hello {name}, welcome", "Willkommen, {name")).toContain("does not parse");
    expect(refusal("de", "Hello {name}, welcome", "Willkommen, {name}")).toBe("");
  });

  test("a never-translate term translated; the unit `in` is not seen inside a sentence", () => {
    expect(refusal("ar", "Send the code in Telegram", "أرسل الرمز في تيليجرام")).toContain('"Telegram" must stay as written');
    expect(refusal("ar", "Send the code in Telegram", "أرسل الرمز في Telegram")).toBe("");
    expect(refusal("de", "Use 5 mg of Ketamine in the morning", "Morgens 5 Milligramm Ketamin geben")).toContain('"mg" must stay as written');
    expect(refusal("de", "Use 5 mg of Ketamine in the morning", "Morgens 5 mg Ketamin geben")).toContain('"Ketamine" must stay as written');
    expect(refusal("de", "Use 5 mg of Ketamine in the morning", "Morgens 5 mg Ketamine geben")).toBe("");
    const never = glossaryLib.makeNeverMatcher(repo.load(root).glossary);
    const found = (text: string) => never(text).map((t: { term: string }) => t.term);
    expect(found("Sign in to go on")).toEqual([]);
    expect(found("Height: 70 in")).toEqual(["in"]);
    expect(found("Height (in)")).toEqual(["in"]);
    expect(found("{dose} mg")).toEqual(["mg"]);
    expect(found("Timing matters")).toEqual([]);
    expect(found("Antibiotic given?")).toEqual([]); // a kind of drug, not a name
  });

  test("the word `in` after a value is not the unit inch; a real `12 in` is", () => {
    const never = glossaryLib.makeNeverMatcher(repo.load(root).glossary);
    const found = (text: string) => never(text).map((t: { term: string }) => t.term);
    // The two sentences the tool refused drafts for: "in" is the word, not inches.
    expect(found("{drug}: {total} in all")).toEqual([]);
    expect(found("Open port 8000 in the firewall")).toEqual([]);
    expect(found("Give {dose} mg in {minutes} minutes")).toEqual(["mg"]);
    // The unit: at the end, before a bracket, a comma, a slash or a stop.
    expect(found("Height: 12 in")).toEqual(["in"]);
    expect(found("{feet} ft {inches} in")).toEqual(["in"]);
    expect(found("{height} in ({cm} cm)")).toContain("in");
    expect(found("Between 10 in, and 20 in.")).toEqual(["in"]);
  });

  test("Arabic digits, direction controls and Arabic letters in the German file", () => {
    expect(refusal("ar", "Use 5 mg of Ketamine in the morning", "استخدم ٥ mg من Ketamine صباحًا")).toContain("Arabic or Persian digits");
    expect(refusal("ar", "Welcome back", "\u202bمرحبًا بعودتك\u202c")).toContain("direction control character");
    expect(refusal("de", "Welcome back", "مرحبًا بعودتك")).toContain("Arabic letters in the German file");
  });

  test("a plural form: a broken one is refused, # may be left out only where one number is meant", () => {
    const forms = rowsOf("ar").filter((r) => r.english.includes("waiting")).map((r) => r.form);
    expect(forms).toEqual(["zero", "one", "two", "few", "many", "other"]);
    expect(rowsOf("de").filter((r) => r.english.includes("waiting")).map((r) => r.form)).toEqual(["one", "other"]);
    expect(refusal("ar", "# patients are waiting", "{count, plural, one {مريض}", "few")).toContain("does not parse");
    expect(refusal("ar", "# patients are waiting", "مرضى ينتظرون", "few")).toContain("the number sign # is missing");
    expect(refusal("ar", "# patients are waiting", "مريضان ينتظران", "two")).toBe("");
    expect(refusal("ar", "# patients are waiting", "{n, plural, one {x} other {y}}", "many")).toContain("{n} is not in the English");
  });

  test("a reviewed row is never replaced by a text without a review mark", () => {
    repo.importReturned(root, "de", saveAs(edit(sent("de"), "Restart the sync service", { translation: "Synchronisierungsdienst neu starten", ...REVIEWED })), { today: "2026-12-24" });
    expect(rowOf("de", "Restart the sync service").status).toBe("reviewed");
    // An older copy of the file comes back: a draft text for that row, no review mark.
    const old = dry("de", saveAs(edit(sent("de"), "Restart the sync service", { translation: "Sync-Dienst neustarten", status: "machine", reviewer: "", reviewed_on: "" })));
    expect(old.report.refused[0].reason).toContain("The reviewed text was kept");
    expect(old.rendered[repo.files.review("de")]).toBe(fileOf(repo.files.review("de")));
    // Cleared in the sheet: the same.
    const cleared = dry("de", saveAs(edit(sent("de"), "Restart the sync service", { translation: "", status: "" })));
    expect(cleared.report.refused).toHaveLength(1);
    // Untouched in an old copy (same text, no mark): kept, nothing to report.
    const same = dry("de", saveAs(edit(sent("de"), "Restart the sync service", { status: "machine", reviewer: "" })));
    expect(same.report.refused).toEqual([]);
    expect(same.report.keptReviewed).toBe(1);
    // A second review that changes the text is taken, and said.
    const second = dry("de", saveAs(edit(sent("de"), "Restart the sync service", { translation: "Synchronisationsdienst neu starten", ...REVIEWED })));
    expect(second.report.changedReviewed).toHaveLength(1);
  });
});

describe("catalogs", () => {
  test("Arabic plural: six rows in, one message out, and the facade picks the right form", () => {
    const texts: Row = { zero: "لا مرضى ينتظرون", one: "مريض واحد ينتظر", two: "مريضان ينتظران", few: "# مرضى ينتظرون", many: "# مريضًا ينتظرون", other: "# مريض ينتظرون" };
    let rows = sent("ar");
    for (const form of Object.keys(texts).slice(0, 5)) rows = edit(rows, form === "one" ? "# patient is waiting" : "# patients are waiting", { translation: texts[form], ...REVIEWED }, form);
    const key = pluralMessage({ one: "# patient is waiting", other: "# patients are waiting" });
    // Five of six forms: no entry yet, the English is shown.
    expect(JSON.parse(dry("ar", saveAs(rows)).rendered[repo.files.catalog("ar")])[key]).toBeUndefined();
    rows = edit(rows, "# patients are waiting", { translation: texts.other, ...REVIEWED }, "other");
    const catalog = JSON.parse(dry("ar", saveAs(rows)).rendered[repo.files.catalog("ar")]);
    expect(catalog[key]).toBe(`{count, plural, zero {${texts.zero}} one {${texts.one}} two {${texts.two}} few {${texts.few}} many {${texts.many}} other {${texts.other}}}`);
    const ar = createI18n("ar", catalog);
    const say = (n: number) => ar.plural(n, { one: "# patient is waiting", other: "# patients are waiting" });
    expect([0, 1, 2, 5, 11, 100].map(say)).toEqual([texts.zero, texts.one, texts.two, "5 مرضى ينتظرون", "11 مريضًا ينتظرون", "100 مريض ينتظرون"]);
  });

  test("one entry per line, sorted; the context is in the key; table-only texts are left out", () => {
    let rows = edit(sent("de"), "Save", { translation: "Speichern", ...REVIEWED });
    rows = edit(rows, "Welcome to {org}, open Telegram to go on.", { translation: "Willkommen bei {org}, öffnen Sie Telegram.", ...REVIEWED });
    for (const r of rows.filter((x) => x.english === "Order")) Object.assign(r, { translation: r.note.includes("verb") ? "Anordnen" : "Reihenfolge", ...REVIEWED });
    const text: string = dry("de", saveAs(rows)).rendered[repo.files.catalog("de")];
    const lines = text.trimEnd().split("\n");
    expect([lines[0], lines[lines.length - 1]]).toEqual(["{", "}"]);
    expect(lines.slice(1, 3)).toEqual([`"Order\u241fnoun": "Reihenfolge",`, `"Order\u241fverb": "Anordnen",`]);
    expect(lines[lines.length - 2]).toBe(`"Save": "Speichern"`);
    expect(Object.keys(JSON.parse(text))).toEqual(Object.keys(JSON.parse(text)).sort());
    expect(JSON.parse(text)["Welcome to {org}, open Telegram to go on."]).toBeUndefined();
    const de = createI18n("de", JSON.parse(text));
    expect(de.t("Order", undefined, { context: "verb" })).toBe("Anordnen");
    expect(de.t("Save")).toBe("Speichern");
  });

  test("space at the ends of the English is put back around the translation", () => {
    expect(rowsLib.catalogOf("de", [{ message: " (draft)", kinds: ["text"] }], [{ id: rowsLib.makeId("de", " (draft)", ""), translation: "(Entwurf)" }])).toEqual({ " (draft)": " (Entwurf)" });
  });
});

describe("a changed English text", () => {
  test("the old row leaves, the new row is new with the old translation as `previous`; put back, the row returns", () => {
    repo.importReturned(root, "de", saveAs(edit(sent("de"), "Delete this user", { translation: "Dieses Benutzerkonto löschen", ...REVIEWED })), { today: "2026-12-24" });
    const users = "apps/web/components/adminDashboard/Users.tsx";
    const was = fileOf(users);
    const oldId = rowOf("de", "Delete this user").id;
    put(users, was.replace("Delete this user", "Delete this user?"));
    const result = repo.extract(root);
    expect(result.stats.de).toMatchObject({ added: 1, left: 1, setAside: 1, previousFilled: 1 });
    expect(rowsOf("de").some((r) => r.id === oldId)).toBe(false);
    expect(rowOf("de", "Delete this user?")).toMatchObject({ status: "new", translation: "", previous: "Dieses Benutzerkonto löschen" });
    expect(fileOf(repo.files.gone("de"))).toContain("Dieses Benutzerkonto löschen");
    expect(JSON.parse(fileOf(repo.files.catalog("de")))["Delete this user"]).toBeUndefined();
    expect(checkAll(root).errors).toEqual([]);
    // A file made before the change comes back with that row: it is named, and kept aside.
    const late = dry("de", saveAs([{ id: oldId, english: "Delete this user", translation: "Dieses Konto löschen", ...REVIEWED }], { columns: ["id", "english", "translation", "status", "reviewer", "reviewed_on"] }));
    expect(late.report.refused[0].reason).toContain("no longer in the apps");
    expect(late.rendered[repo.files.gone("de")]).toContain("Dieses Konto löschen");
    // The English comes back (a revert): so does the reviewed row.
    put(users, was);
    expect(repo.extract(root).stats.de).toMatchObject({ restored: 1 });
    expect(rowOf("de", "Delete this user")).toMatchObject({ status: "reviewed", translation: "Dieses Benutzerkonto löschen", reviewer: "A. B." });
    expect(checkAll(root).errors).toEqual([]);
  });
});

describe("check", () => {
  test("passes on what the tool wrote", () => {
    expect(checkAll(root).errors).toEqual([]);
  });

  const withFile = (rel: string, change: (text: string) => string, look: () => void) => {
    const was = fileOf(rel);
    put(rel, change(was));
    try {
      look();
    } finally {
      put(rel, was);
    }
  };
  const errorsNow = (): string => checkAll(root).errors.join("\n");

  test("a catalog edited by hand", () => {
    withFile(repo.files.catalog("de"), (t) => t.replace("neu starten", "neustarten"), () => expect(errorsNow()).toContain("de.json: not what"));
  });
  test("a review file edited by hand: shape, a dropped placeholder, a status without a name", () => {
    const id = rowOf("de", "Hello {name}, welcome").id;
    withFile(repo.files.review("de"), (t) => t.replace(new RegExp(`^(${id},[^\\n]*welcome\\"?,,),`, "m"), "$1Willkommen,").replace(new RegExp(`^(${id},.*),new,,,$`, "m"), "$1,reviewed,,,"), () => {
      const errors = errorsNow();
      expect(errors).toContain("{name} of the English is missing");
      expect(errors).toContain("reviewed, but nobody is named");
    });
    withFile(repo.files.review("de"), (t) => t.split("\n").slice(0, -3).join("\n") + "\n", () => expect(errorsNow()).toContain("rows missing"));
    withFile(repo.files.review("de"), (t) => t.replace(/\n/g, "\r\n"), () => expect(errorsNow()).toContain("not written the way the tool writes them"));
  });
  test("a status file that is out of step", () => {
    withFile(repo.files.status, (t) => t.replace('"draft": true', '"draft": false'), () => expect(errorsNow()).toContain("status.json: not what the review files give"));
  });
  test("the glossary: one meaning twice, a translated never-translate row", () => {
    withFile(glossaryLib.GLOSSARY_FILE, (t) => t + "Save,حفظ,Sichern,,button,Again.,machine\nml,مل,,yes,unit,Unit.,machine\n", () => {
      const errors = errorsNow();
      expect(errors).toContain('"Save" (button) is also on line 3');
      expect(errors).toContain('"ml" is never translated but has a translation');
    });
  });
  test("an English text that formats a number or a date inside the message", () => {
    withFile(sources.SOURCE_FILE, (t) => t + JSON.stringify({ message: "Due {when, date, short}", kinds: ["t"], apps: ["web"], audience: "clinical", places: 1, refs: ["apps/web/x.tsx:1"] }) + "\n", () => {
      expect(errorsNow()).toContain("formats a date inside the message");
    });
  });
  test("a glossary word not used is a report, not a failure", () => {
    const rows = edit(sent("de"), "Give the dose", { translation: "Menge geben", ...REVIEWED });
    repo.importReturned(root, "de", saveAs(rows), { today: "2026-12-24" });
    const result = checkAll(root);
    expect(result.errors).toEqual([]);
    const report = result.reports.find((r: { title: string }) => r.title.includes("glossary term"));
    expect(report.examples.join("\n")).toContain("glossary has Dose = Dosis");
  });
  test("Telegram in Arabic letters: refused in a new translation, only reported when it is the patient table's text", () => {
    const text = "Welcome to {org}, open Telegram to go on.";
    const table = "مرحبًا بكم في {org}، افتح تيليجرام للمتابعة.";
    expect(dry("ar", saveAs(edit(sent("ar"), text, { translation: "أهلًا بكم في {org}، افتح تيليجرام.", ...REVIEWED }))).report.refused[0].reason).toContain('"Telegram" must stay as written');
    repo.importReturned(root, "ar", saveAs(edit(sent("ar"), text, { translation: table, ...REVIEWED })), { today: "2026-12-24" });
    const result = checkAll(root);
    expect(result.errors).toEqual([]);
    expect(result.reports.find((r: { title: string }) => r.title.includes("patient tables use today")).examples[0]).toContain('"Telegram" must stay as written');
  });
});

describe("status", () => {
  test("counts per language and audience, and draft until every patient and safety row is reviewed", () => {
    const state = repo.load(root);
    const status = rowsLib.statusOf(state.entries, { ar: state.review.ar.rows, de: state.review.de.rows });
    expect(status.languages.de.draft).toBe(true);
    expect(status.languages.de.all.reviewed).toBeGreaterThan(0);
    expect(JSON.parse(fileOf(repo.files.status))).toEqual(status);
    const all = state.review.de.rows.map((r: Row) => (r.safety === "yes" || r.audience === "patient" ? { ...r, status: "reviewed" } : r));
    expect(rowsLib.statusOf(state.entries, { ar: [], de: all }).languages.de).toMatchObject({ draft: false, unreadPatientOrSafety: 0 });
    expect(rowsLib.statusOf(state.entries, { ar: [], de: all }).languages.ar.draft).toBe(true);
  });
});

describe("the review file itself", () => {
  test("byte order mark, header, quotes only where needed, no line break inside a cell", () => {
    const text = fileOf(repo.files.review("ar"));
    expect(text.startsWith("\ufeffid,audience,safety,english,form,translation,where,note,status,reviewer,reviewed_on,previous\n")).toBe(true);
    expect(text.split("\n").length - 2).toBe(rowsOf("ar").length);
    expect(csv.quoteCell("plain")).toBe("plain");
    expect(csv.quoteCell('a "b", c')).toBe('"a ""b"", c"');
    expect(csv.quoteCell("two\nlines\tand a tab \\ slash")).toBe("two\\nlines\\tand a tab \\\\ slash");
    expect(csv.fromCell(csv.toCell("two\nlines\tand a tab \\n slash"))).toBe("two\nlines\tand a tab \\n slash");
  });
  test("ids are short, start with a letter and differ per language and form", () => {
    const ids = [...rowsOf("ar"), ...rowsOf("de")].map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^r[0-9a-f]{10}$/);
  });
  test("a cell with a quote in the middle and a file that ends inside a quote are read without losing rows", () => {
    const parsed = csv.parseCsv('id,translation\nr1,say "hi" now\nr2,"open\n');
    expect(parsed.rows[1].cells).toEqual(["r1", 'say "hi" now']);
    expect(parsed.unclosedQuote).toBe(true);
  });
});

describe("marker on, marker off: the same English", () => {
  test("the made-up screens draw the same text either way", () => {
    expect(english.compareApps(root).differing).toEqual([]);
    expect(english.compareApps(root).files).toBe(5);
  });
  test("the comparison notices a changed text, a dropped space and a lost value", () => {
    const file = "/x/apps/web/Screen.tsx";
    const off = english.drawn(`export function S({ name }: any) {\n  return <p>Hello {name}, welcome <b>back</b></p>;\n}\n`, file);
    const on = (jsx: string) => english.drawn(`import { __t, __tx } from "@firstline/shared/i18n/auto"; export function S({ name }: any) {\n  return ${jsx};\n}\n`, file);
    expect(on(`<p>{__tx("Hello {name}, welcome", { name })}{" "}<b>{__t("back")}</b></p>`)).toBe(off);
    expect(on(`<p>{__tx("Hello {name}, welcome", { name })}<b>{__t("back")}</b></p>`)).not.toBe(off);
    expect(on(`<p>{__tx("Hello {name} welcome", { name })}{" "}<b>{__t("back")}</b></p>`)).not.toBe(off);
    expect(on(`<p>{__tx("Hello {name}, welcome", {})}{" "}<b>{__t("back")}</b></p>`)).not.toBe(off);
    // Text in an attribute and in a call is compared too.
    const attr = (code: string) => english.drawn(`import { __t } from "@firstline/shared/i18n/auto"; export function S({ id }: any) {\n  toast(${code});\n  return <input placeholder={${code}} />;\n}\n`, file);
    expect(attr(`__t("Search patients")`)).toBe(attr(`"Search patients"`));
    expect(attr(`__t("Search patient")`)).not.toBe(attr(`"Search patients"`));
    expect(attr(`__t("Delete {id}", { id })`)).toBe(attr("`Delete ${id}`"));
    expect(attr(`__t("Delete {id}", { id: other })`)).not.toBe(attr("`Delete ${id}`"));
  });
});
