// components/anesthesia-drugs/MissionDrugSheetView.test.ts
// A mission's drugs sheet (phases DR2 and DR2A), read from its rendered text. Made-up rows: the
// drugs are not drugs, and a note is plainly a test value.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { SHEET_KEEPERS_WORDS, SHEET_READ_ONLY, type DrugSheetChange, type DrugSheetResponse, type DrugSheetRowView, type SheetMove } from "@firstline/shared/anesthesia";
import { ANESTHESIA_BADGE_LABEL, ANESTHESIA_BETA_NOTE, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { outcomeLines, saveBodyOf } from "./MissionDrugSheetPage";
import { MissionDrugSheetView, type MissionDrugSheetViewProps, type SheetDraft } from "./MissionDrugSheetView";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const NOW = new Date("2027-01-02T12:00:00.000Z");
const ago = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
const DAY = 24 * 60;

const row = (over: Partial<DrugSheetRowView>): DrugSheetRowView => ({
  id: "00000000-0000-4000-8000-000000000001",
  missionId: "00000000-0000-4000-8000-0000000000aa",
  scopeKey: "00000000-0000-4000-8000-0000000000aa",
  drugKey: "testdrug_one",
  name: "Testdrug One",
  strength: null,
  amountUnit: null,
  onSite: "not_known",
  amount: null,
  amountNote: null,
  onSiteByName: null,
  onSiteAt: null,
  needed: false,
  neededAmount: null,
  neededNote: null,
  neededByName: null,
  neededAt: null,
  note: null,
  source: "team",
  reportedByName: null,
  updatedById: null,
  updatedByName: "Made-up Keeper",
  updatedAt: ago(7 * DAY),
  createdAt: ago(7 * DAY),
  listState: "listed",
  clashes: [],
  ...over,
});

// In the order the server sends them (by name). Zeta is needed and typed long ago; Alpha is neither.
const ROWS: DrugSheetRowView[] = [
  row({ id: "00000000-0000-4000-8000-000000000001", name: "Testdrug Alpha", onSite: "no", onSiteByName: "Made-up Keeper", onSiteAt: ago(5) }),
  row({ id: "00000000-0000-4000-8000-000000000002", name: "Testdrug Mid", strength: "test strength 9%", onSite: "yes", amountNote: "made-up on-site note", onSiteByName: "Made-up Keeper", onSiteAt: ago(3 * 60), needed: true, neededNote: "made-up needed note", neededByName: "Made-up Other", neededAt: ago(2 * DAY), note: "made-up row note", listState: "typed", drugKey: null }),
  row({ id: "00000000-0000-4000-8000-000000000003", name: "Testdrug Zeta", onSite: "not_known", needed: true, neededByName: "Made-up Keeper", neededAt: ago(400 * DAY), listState: "not_in_list" }),
];

const sheet = (may: SheetMove[], rows = ROWS, keepers: DrugSheetResponse["keepers"] = "lead"): DrugSheetResponse => ({
  mission: { id: "00000000-0000-4000-8000-0000000000aa", name: "Made-up Mission", completed: false },
  keepers,
  may,
  rows,
});

const noop = () => undefined;
const handlers: MissionDrugSheetViewProps["on"] = { retry: noop, filter: noop, edit: noop, addTyped: noop, change: noop, cancel: noop, save: noop, history: noop, keepers: noop, fromList: noop };
const props = (over: Partial<MissionDrugSheetViewProps>): MissionDrugSheetViewProps => ({
  mission: { id: "00000000-0000-4000-8000-0000000000aa", name: "Made-up Mission" },
  load: { phase: "ready", sheet: sheet(["keep", "choose_keepers"]) },
  filter: "all",
  draft: null,
  busy: false,
  notice: null,
  history: null,
  now: NOW,
  formatWhen: (iso) => `when(${iso})`,
  on: handlers,
  ...over,
});
const withRecord = (on: boolean, child: React.ReactElement) =>
  React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures: on ? [ANESTHESIA_RECORD_FEATURE] : [] }, children: child });
const draw = (over: Partial<MissionDrugSheetViewProps> = {}, on = true) => renderToStaticMarkup(withRecord(on, React.createElement(MissionDrugSheetView, props(over))));
const count = (html: string, mark: string) => (html.match(new RegExp(mark, "g")) ?? []).length;

describe("the page", () => {
  const html = draw();
  const shown = text(html);

  test("with the anesthesia record off the page draws nothing, whatever it was handed", () => {
    expect(draw({}, false)).toBe("");
    expect(draw({ load: { phase: "loading" } }, false)).toBe("");
  });

  test("the title with the In review mark, the mission, the record's line, and the sentence on what the page is", () => {
    expect(shown).toContain("Drugs on this mission");
    expect(shown).toContain(ANESTHESIA_BADGE_LABEL);
    expect(ANESTHESIA_BADGE_LABEL).toBe("In review");
    expect(shown).toContain(ANESTHESIA_BETA_NOTE);
    expect(shown).toContain("Made-up Mission");
    expect(shown).toContain("What people typed about what is on site and what is needed. The app works nothing out of it, and the anesthesia record never reads it.");
    expect(shown).not.toMatch(/\bbeta\b/i);
  });

  test("loading and failed say so, and draw no row", () => {
    const loading = draw({ load: { phase: "loading" } });
    expect(text(loading)).toContain("Loading the sheet…");
    expect(count(loading, "data-sheet-row=")).toBe(0);
    const failed = draw({ load: { phase: "failed" } });
    expect(text(failed)).toContain("The sheet could not be loaded. Check the connection and try again.");
    expect(failed).toContain("data-load-failed");
  });

  test("a row shows what was typed, as typed, with who typed each part and how long ago", () => {
    const mid = html.slice(html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000002"'), html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000003"'));
    const words = text(mid);
    expect(words).toContain("Testdrug Mid test strength 9%");
    expect(words).toContain("A typed name, not from the drug list");
    expect(words).toContain("Yes · made-up on-site note");
    expect(words).toContain("Made-up Keeper · 3 h ago");
    expect(words).toContain("Needed · made-up needed note");
    expect(words).toContain("Made-up Other · 2 days ago");
    expect(words).toContain("made-up row note");
    // The exact moment is there for whoever asks (a tooltip), in the page's own date form.
    expect(mid).toContain(`title="when(${ago(3 * 60)})"`);
    const first = text(html.slice(html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000001"'), html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000002"')));
    expect(first).toContain("No Made-up Keeper · 5 min ago");
    expect(first).toContain("Not needed");
    const last = text(html.slice(html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000003"')));
    expect(last).toContain("Not known");
    expect(last).toContain("Not in the drug list any more");
  });

  test("rows keep the order the server sent, whatever was typed about them", () => {
    const order = (h: string) => [...h.matchAll(/data-sheet-row="[^"]*(\d)"/g)].map((m) => m[1]);
    expect(order(html)).toEqual(["1", "2", "3"]);
    const turned = draw({ load: { phase: "ready", sheet: sheet(["keep"], [...ROWS].reverse()) } });
    expect(order(turned)).toEqual(["3", "2", "1"]);
  });

  test("an age is text in the same markup for a value typed minutes ago and one typed over a year ago", () => {
    const stamps = [...html.matchAll(/<span[^>]*data-stamp[^>]*>.*?<\/time><\/span>/g)].map((m) => m[0]);
    expect(stamps.length).toBe(4);
    // Take out what differs by nature (the name, the moment, the age in words): what is left is the same.
    const shape = (s: string) => s.replace(/<bdi>[^<]*<\/bdi>/, "<bdi></bdi>").replace(/dateTime="[^"]*"/i, "").replace(/title="[^"]*"/, "").replace(/>[^<>]*<\/time>/, "></time>");
    expect(new Set(stamps.map(shape)).size).toBe(1);
    expect(text(html)).toContain("Made-up Keeper · 400 days ago");
    // No word and no mark judges an age or a value.
    expect(shown).not.toMatch(/\b(old|stale|out of date|outdated|expired|overdue|recent|fresh|warning|low|enough|short by|shortfall|missing|forecast|suggest|recommend|should|order more|bring)\b/i);
    expect(html).not.toMatch(/text-(destructive|warning|success)|bg-(destructive|warning|success)|text-red|text-amber|text-green|bg-red|bg-amber|bg-green/);
  });

  test("the filters are the person's question: they hide rows and say nothing about them", () => {
    expect(count(html, "data-sheet-filter=")).toBe(3);
    expect(shown).toContain("All");
    expect(shown).toContain("Needed, not on site");
    const needed = draw({ filter: "needed" });
    expect([...needed.matchAll(/data-sheet-row="[^"]*(\d)"/g)].map((m) => m[1])).toEqual(["2", "3"]);
    const notOnSite = draw({ filter: "needed_not_on_site" });
    expect([...notOnSite.matchAll(/data-sheet-row="[^"]*(\d)"/g)].map((m) => m[1])).toEqual(["3"]);
    // No count of rows anywhere, with a filter on or off.
    for (const h of [html, needed, notOnSite]) expect(text(h)).not.toMatch(/\(\d+\)|\b\d+ (rows?|drugs?|needed|short)\b/i);
    const none = draw({ filter: "needed", load: { phase: "ready", sheet: sheet(["keep"], [ROWS[0]]) } });
    expect(text(none)).toContain("No row of the sheet answers this.");
  });

  test("an empty sheet says so, and offers a keeper the drug list and a typed name", () => {
    const empty = draw({ load: { phase: "ready", sheet: sheet(["keep"], []) } });
    expect(text(empty)).toContain("Nothing is on this sheet yet.");
    expect(text(empty)).toContain("Start from the drug list");
    expect(text(empty)).toContain("Add a typed name");
    expect(text(html)).toContain("Add the rest of the drug list");
  });
});

describe("what the caller may do is drawn from the server's answer and nothing else", () => {
  test("a keeper who may also choose: a Change button per row, the two ways to add, the keepers choice", () => {
    const html = draw();
    expect(count(html, "data-row-edit")).toBe(3);
    expect(count(html, "data-from-list")).toBe(1);
    expect(count(html, "data-add-typed")).toBe(1);
    expect(count(html, "data-keepers-choice=")).toBe(2);
    expect(html).not.toContain("data-read-only");
    expect(text(html)).toContain(SHEET_KEEPERS_WORDS.lead);
    expect(text(html)).toContain(SHEET_KEEPERS_WORDS.anesthesia_staff);
    expect(text(html)).toContain("Everyone on the mission can read the sheet.");
  });

  test("a keeper who may not choose (anesthesia staff): the rows' controls, and who keeps the sheet as a sentence", () => {
    const html = draw({ load: { phase: "ready", sheet: sheet(["keep"], ROWS, "anesthesia_staff") } });
    expect(count(html, "data-row-edit")).toBe(3);
    expect(count(html, "data-keepers-choice=")).toBe(0);
    expect(text(html)).toContain(SHEET_KEEPERS_WORDS.anesthesia_staff);
    expect(text(html)).not.toContain(`${SHEET_KEEPERS_WORDS.lead} `);
  });

  test("a member who only reads: every row and its History, no control that changes anything, and the sentence that says why", () => {
    const html = draw({ load: { phase: "ready", sheet: sheet([]) } });
    expect(count(html, "data-sheet-row=")).toBe(3);
    expect(count(html, "data-row-history")).toBe(3);
    for (const mark of ["data-row-edit", "data-from-list", "data-add-typed", "data-keepers-choice=", "data-row-form", "<form", "<input"]) expect({ mark, n: count(html, mark) }).toEqual({ mark, n: 0 });
    expect(text(html)).toContain(SHEET_READ_ONLY);
    expect(text(html)).toContain(SHEET_KEEPERS_WORDS.lead);
  });

  test("a draft handed to a reader by mistake still draws no form: the answer decides, not the draft", () => {
    const draft: SheetDraft = { rowId: ROWS[0].id, name: "Testdrug Alpha", strength: "", onSite: "no", amountNote: "", needed: false, neededNote: "", note: "" };
    const html = draw({ load: { phase: "ready", sheet: sheet([]) }, draft });
    expect(count(html, "data-row-form")).toBe(0);
  });
});

describe("changing a row, its history, and two people on one part", () => {
  const draft: SheetDraft = { rowId: ROWS[1].id, name: "Testdrug Mid", strength: "test strength 9%", onSite: "yes", amountNote: "made-up on-site note", needed: true, neededNote: "made-up needed note", note: "made-up row note" };

  test("the form of a stored row holds its three parts and no name field; a new row asks for a name and a strength", () => {
    const html = draw({ draft });
    expect(count(html, "data-row-form=")).toBe(1);
    expect(count(html, "data-on-site-choice=")).toBe(3);
    expect(html).toContain('value="made-up on-site note"');
    expect(html).toContain('value="made-up needed note"');
    expect(html).toContain('value="made-up row note"');
    expect(html).not.toContain("sheet-name-");
    const fresh = draw({ draft: { rowId: null, name: "", strength: "", onSite: "not_known", amountNote: "", needed: false, neededNote: "", note: "" } });
    expect(fresh).toContain("sheet-name-new");
    expect(fresh).toContain("sheet-strength-new");
    expect(text(fresh)).toContain("Strength, as written on the pack");
    // Every note field is as long as the table's column and no longer.
    expect(html).toContain('maxLength="40"');
    expect(html).toContain('maxLength="200"');
  });

  test("a save sends only the parts that changed, each whole, with the time and what the form was opened on", () => {
    const typedAt = "2027-01-02T12:00:00.000Z";
    expect(saveBodyOf(draft, ROWS[1], typedAt)).toBeNull();
    expect(saveBodyOf({ ...draft, neededNote: " changed " }, ROWS[1], typedAt)).toEqual({
      rowId: ROWS[1].id,
      add: null,
      needed: { needed: true, neededNote: "changed", typedAt, seen: { needed: true, neededNote: "made-up needed note" } },
    });
    const all = saveBodyOf({ ...draft, onSite: "no", amountNote: "", needed: false, note: "" }, ROWS[1], typedAt)!;
    expect(Object.keys(all).sort()).toEqual(["add", "needed", "onSite", "rest", "rowId"]);
    expect(all.onSite).toEqual({ onSite: "no", amountNote: null, typedAt, seen: { onSite: "yes", amountNote: "made-up on-site note" } });
    expect(all.rest).toEqual({ note: null, typedAt, seen: { note: "made-up row note" } });
    // A new typed name: the name and strength as typed, and only the parts that say something.
    expect(saveBodyOf({ rowId: null, name: " Testdrug New ", strength: "", onSite: "not_known", amountNote: "", needed: true, neededNote: "", note: "" }, null, typedAt)).toEqual({
      rowId: null,
      add: { drugKey: null, name: "Testdrug New", strength: null },
      needed: { needed: true, neededNote: null, typedAt, seen: null },
    });
  });

  const line = (over: Partial<DrugSheetChange>): DrugSheetChange => ({
    id: "00000000-0000-4000-8000-0000000000c1",
    rowId: ROWS[1].id,
    part: "on_site",
    before: { onSite: "no", amount: null, amountNote: "made-up, theirs", byName: "Made-up Other", at: ago(20) },
    after: { onSite: "yes", amount: null, amountNote: "made-up, mine" },
    byName: "Made-up Keeper",
    typedAt: ago(10),
    at: ago(9),
    via: "web",
    kept: true,
    ...over,
  });

  test("a row's history: each line says the part, what it became, what it was and whose that was, who typed it and when", () => {
    const changes = [line({}), line({ id: "00000000-0000-4000-8000-0000000000c2", part: "row", before: null, after: { name: "Testdrug Mid", strength: "test strength 9%", drugKey: null }, typedAt: ago(7 * DAY), at: ago(7 * DAY) })];
    const html = draw({ history: { rowId: ROWS[1].id, load: { changes, capped: true } } });
    const list = text(html.slice(html.indexOf("data-row-history-list")));
    expect(list).toContain("On site : Yes · made-up, mine");
    expect(list).toContain("Before: No · made-up, theirs · Made-up Other");
    expect(list).toContain("Made-up Keeper · 10 min ago");
    expect(list).toContain("Row : Testdrug Mid test strength 9%");
    expect(list).toContain("Only the newest 100 lines are shown.");
    expect(text(draw({ history: { rowId: ROWS[1].id, load: "loading" } }))).toContain("Loading the history…");
    expect(text(draw({ history: { rowId: ROWS[1].id, load: "failed" } }))).toContain("The history could not be loaded.");
    expect(text(draw({ history: { rowId: ROWS[1].id, load: { changes: [], capped: false } } }))).toContain("Nothing has been changed on this row yet.");
  });

  test("two people on one part: the row shows both for a day, the kept one and the one that was not", () => {
    const clashes = [
      line({ id: "00000000-0000-4000-8000-0000000000c3", kept: false, byName: "Made-up Other", after: { onSite: "not_known", amount: null, amountNote: "made-up, typed earlier" }, before: { onSite: "yes", amount: null, amountNote: "made-up, mine", byName: "Made-up Keeper", at: ago(10) }, typedAt: ago(15), at: ago(2) }),
      line({ before: { onSite: "no", amount: null, amountNote: "made-up, theirs", byName: "Made-up Other", at: ago(20), unseen: true } }),
    ];
    const html = draw({ load: { phase: "ready", sheet: sheet(["keep"], [ROWS[0], { ...ROWS[1], clashes }, ROWS[2]]) } });
    expect(count(html, "data-row-clashes")).toBe(1);
    const block = text(html.slice(html.indexOf("data-row-clashes"), html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000003"')));
    expect(block).toContain("On site : Not known · made-up, typed earlier (not kept: an entry typed later stands)");
    expect(block).toContain("Stands: Yes · made-up, mine · Made-up Keeper");
    expect(block).toContain("On site : Yes · made-up, mine (typed while someone else had changed it)");
    expect(block).toContain("Before: No · made-up, theirs · Made-up Other");
    expect(count(html, 'data-kept="no"')).toBe(1);
  });

  test("a device whose clock was ahead: the line says the time it arrived is shown", () => {
    const html = draw({ history: { rowId: ROWS[1].id, load: { changes: [line({ typedAt: null })], capped: false } } });
    expect(text(html)).toContain("The device's clock was ahead, so the time it arrived is shown.");
  });

  test("what a save's answer says: nothing for a plain save, both values when two people met", () => {
    const when = (iso: string) => `when(${iso})`;
    expect(outcomeLines([{ part: "on_site", outcome: "saved", replaced: null }, { part: "needed", outcome: "unchanged" }], when)).toEqual([]);
    expect(outcomeLines([{ part: "on_site", outcome: "not_kept", stands: { values: { onSite: "yes", amount: null, amountNote: "made-up, theirs" }, byName: "Made-up Other", at: ago(1) } }], when)).toEqual([
      `On site: your change was not kept. Made-up Other typed a later one (Yes · made-up, theirs, when(${ago(1)})). Yours is in the history.`,
    ]);
    expect(outcomeLines([{ part: "needed", outcome: "saved", replaced: { values: { needed: true, neededAmount: null, neededNote: null }, byName: "Made-up Other", at: ago(4) } }], when)).toEqual([
      `Needed: Made-up Other had changed this while you were typing (Needed, when(${ago(4)})). Yours was typed later and is kept. Theirs is in the history.`,
    ]);
  });

  test("a notice on a row is drawn on that row; the server's sentence is shown as it came", () => {
    const html = draw({ notice: { rowId: ROWS[0].id, problem: true, lines: ["Made-up refusal sentence."] } });
    expect(count(html, "data-sheet-notice")).toBe(1);
    const first = html.slice(html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000001"'), html.indexOf('data-sheet-row="00000000-0000-4000-8000-000000000002"'));
    expect(text(first)).toContain("Made-up refusal sentence.");
  });
});

describe("the files of the page", () => {
  const read = (name: string) => readFileSync(join(import.meta.dir, name), "utf8");
  const code = (name: string) => read(name).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

  test("every file that draws or asks something asks the modules seam first", () => {
    for (const name of ["MissionDrugSheetView.tsx", "MissionDrugSheetPage.tsx", "DrugSheetLink.tsx"]) {
      expect({ name, asks: /useModule\(ANESTHESIA_RECORD_MODULE\)/.test(code(name)) }).toEqual({ name, asks: true });
    }
    // Nothing is loaded while the record is off.
    expect(code("MissionDrugSheetPage.tsx")).toContain("if (!on) return;");
    expect(code("MissionDrugSheetPage.tsx")).toContain("if (!on) return null;");
  });

  test("the page works out no right: it reads `may` and never the session's account, a marker or a specialty", () => {
    for (const name of ["MissionDrugSheetView.tsx", "MissionDrugSheetPage.tsx", "drugSheetApi.ts", "DrugSheetLink.tsx"]) {
      expect({ name, decides: /accountType|doctorSpecialty|specialt|anesthesia_lead|leadsMission|mayKeepDrugSheet|mayReadDrugSheet|allowedSheetMoves|isCurrentMember|markers/.test(code(name)) }).toEqual({ name, decides: false });
    }
    expect(code("MissionDrugSheetView.tsx")).toContain('may.includes("keep")');
    expect(code("MissionDrugSheetView.tsx")).toContain('may.includes("choose_keepers")');
    // `isAdmin` only decides whether part 1 (used, asked for) is asked for; its route answers nobody else.
    expect(code("MissionDrugSheetPage.tsx").match(/isAdmin/g)?.length).toBe(5);
    expect(code("MissionDrugSheetView.tsx")).not.toContain("isAdmin");
  });

  test("the ways in: the admin's Drugs dialog mounts the link once, and the Theatre list once where its commit is in the tree", () => {
    const web = join(import.meta.dir, "..");
    const mounts = (file: string) => readFileSync(join(web, file), "utf8").match(/<DrugSheetLink /g)?.length ?? 0;
    expect(mounts("anesthesia-drugs/MissionDrugsButton.tsx")).toBe(1);
    // The Theatre list is My cases' file: its mount line is a commit of its own that can be left out.
    expect(mounts("my-cases/TheatreListView.tsx")).toBeLessThanOrEqual(1);
    // The Anesthesia settings page does not lead here on this branch: its Drugs block still holds the
    // sentence the phone's page shares with it, and the phone's own guard holds the two together.
    expect(mounts("anesthesia-settings/MissionAnesthesiaSettingsView.tsx")).toBeLessThanOrEqual(1);
    // The link is an address and nothing else: it carries no right.
    expect(code("DrugSheetLink.tsx")).not.toMatch(/fetch\(|isAdmin|may\b/);
  });
});
