// components/anesthesia-drugs/drugsNeeded.test.ts
// "Add names" and "Print or save the list" on a mission's drugs sheet (phase DR4), read from
// what they draw and from the file they write. Made-up rows: the drugs are not drugs, a number
// is plainly a test value, and a note says it is made up.
import { describe, expect, test } from "bun:test";
import React from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { offerKey, offerState, shortBy, type DrugNameOffer, type DrugNamesResponse, type DrugSheetResponse, type DrugSheetRowView, type SheetMove } from "@firstline/shared/anesthesia";
import { ANESTHESIA_BETA_NOTE, ANESTHESIA_RECORD_FEATURE } from "@firstline/shared/beta-features";
import { parseCsv } from "@firstline/shared/csv";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { tickedAfter, tickedNameSave, type Ticked } from "./addNames";
import { AddNamesView, type AddNamesViewProps } from "./AddNamesView";
import { rowsWith } from "./MissionDrugSheetPage";
import { MissionDrugSheetView, type MissionDrugSheetViewProps } from "./MissionDrugSheetView";
import { NEEDED_CSV_HEADER, neededCsv, neededCsvFileName, neededCsvRecord, neededRows } from "./neededList";
import { NeededListSheet, NeededListView } from "./NeededListView";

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
const MISSION = { id: "00000000-0000-4000-8000-0000000000aa", name: "Made-up Mission" };

const row = (over: Partial<DrugSheetRowView>): DrugSheetRowView => ({
  id: "00000000-0000-4000-8000-000000000001",
  missionId: MISSION.id,
  scopeKey: MISSION.id,
  drugKey: null,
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
  listState: "typed",
  clashes: [],
  ...over,
});

// In the order the server sends them (by name). The numbers are test values.
const ROWS: DrugSheetRowView[] = [
  row({ id: "00000000-0000-4000-8000-000000000001", name: "Testdrug Alpha", onSite: "no", onSiteByName: "Made-up Keeper", onSiteAt: ago(5) }),
  row({
    id: "00000000-0000-4000-8000-000000000002",
    name: "Testdrug Mid",
    strength: "test strength 9%",
    amountUnit: "testboxes",
    onSite: "yes",
    amount: 700,
    amountNote: "made-up on-site note",
    onSiteByName: "Made-up Counter",
    onSiteAt: ago(6 * DAY),
    needed: true,
    neededAmount: 900,
    neededNote: "made-up needed note",
    neededByName: "Made-up Keeper",
    neededAt: ago(2 * DAY),
    note: "made-up row note",
  }),
  row({ id: "00000000-0000-4000-8000-000000000003", name: "Testdrug Plenty", amountUnit: "testvials", onSite: "yes", amount: 50, onSiteByName: "Made-up Counter", onSiteAt: ago(90), needed: true, neededAmount: 5, neededByName: "Made-up Keeper", neededAt: ago(30) }),
  row({ id: "00000000-0000-4000-8000-000000000004", name: "Testdrug Zeta", needed: true, neededNote: "made-up: a few", neededByName: "Made-up Other", neededAt: ago(400 * DAY) }),
];

const offer = (name: string, strength: string | null = null, drugKey: string | null = null): DrugNameOffer => ({ drugKey, name, strength });

const NAMES: DrugNamesResponse = {
  list: [offer("Testdrug Alpha", null, "testdrug_alpha"), offer("Testdrug Listed", "test strength 1%", "testdrug_listed"), offer("Testdrug Listed", "test strength 2%", "testdrug_listed"), offer("Testdrug Zeta", null, "testdrug_zeta")],
  templates: [
    { key: "made_up_one", name: "Made-up template one", drugs: [offer("Testdrug Listed", "test strength 1%", "testdrug_listed"), offer("Testdrug Alpha", null, "testdrug_alpha")] },
    { key: "made_up_two", name: "Made-up template two", drugs: [offer("Testdrug Only In Two", null, "testdrug_two")] },
    { key: "made_up_bare", name: "Made-up template without drugs", drugs: [] },
  ],
  earlier: {
    missions: 3,
    capped: false,
    names: [
      { ...offer("Testdrug Earlier", null, "testdrug_earlier"), missions: 3 },
      { ...offer("testdrug typed by hand"), missions: 1 },
    ],
  },
};

const withRecord = (on: boolean, child: React.ReactElement) =>
  React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures: on ? [ANESTHESIA_RECORD_FEATURE] : [] }, children: child });
const count = (html: string, mark: string) => (html.match(new RegExp(mark, "g")) ?? []).length;
const noop = () => undefined;

// ── Add names ──────────────────────────────────────────────────────────────────────────────

const namesProps = (over: Partial<AddNamesViewProps> = {}): AddNamesViewProps => ({
  load: { phase: "ready", names: NAMES },
  rows: ROWS,
  ticked: new Map(),
  templates: new Set(),
  busy: false,
  problem: null,
  on: { retry: noop, tick: noop, pickTemplate: noop, save: noop, cancel: noop },
  ...over,
});
const drawNames = (over: Partial<AddNamesViewProps> = {}, on = true) => renderToStaticMarkup(withRecord(on, React.createElement(AddNamesView, namesProps(over))));
/** The boxes that are ticked in what was drawn. */
const tickedBoxes = (html: string) => count(html, 'aria-checked="true"');
const boxes = (html: string) => count(html, 'role="checkbox"');

describe("Add names: three lists to tick from", () => {
  const html = drawNames();
  const shown = text(html);

  test("with the anesthesia record off the panel draws nothing", () => {
    expect(drawNames({}, false)).toBe("");
  });

  test("it says what a tick does, and that nothing is ticked or filled in for the person", () => {
    expect(shown).toContain("Add names");
    expect(shown).toContain("Tick the drugs this mission needs. Save puts every ticked name on the sheet as needed. Nothing is ticked for you, and no number is filled in.");
    expect(shown).toContain("The organization's drug list");
    expect(shown).toContain("Drug buttons of templates");
    expect(shown).toContain("Pick the templates you expect to use on this mission. A template names drugs and never a dose.");
    expect(shown).toContain("Used on earlier missions");
    expect(shown).toContain("Drugs the anesthesia records of completed missions name, and in how many of those missions. No amounts.");
    expect(shown).not.toMatch(/\bbeta\b/i);
  });

  test("the app ticks nothing by itself: every box starts empty, whatever the lists and the sheet hold", () => {
    expect(boxes(html)).toBeGreaterThan(0);
    expect(tickedBoxes(html)).toBe(0);
    // Also with every template opened, and on an empty sheet.
    const open = drawNames({ templates: new Set(NAMES.templates.map((t) => t.key)), rows: [] });
    expect(boxes(open)).toBeGreaterThan(boxes(html));
    // The only ticked boxes there are the templates the person picked: no name is.
    expect(tickedBoxes(open)).toBe(NAMES.templates.length);
    expect(count(open, 'data-offer="[^"]*"[^>]*><button[^>]*aria-checked="true"')).toBe(0);
    expect(count(open, 'data-offer="[^"]*"[^>]*><button[^>]*aria-checked="false"')).toBeGreaterThan(5);
    // A tick shows only for a name the person ticked.
    const one = drawNames({ ticked: tickedAfter(new Map(), NAMES.list[1], true) });
    expect(tickedBoxes(one)).toBe(1);
  });

  test("a name the sheet already has as needed takes no tick; one on the sheet that is not needed says so", () => {
    expect(offerState(ROWS, NAMES.list[0])).toBe("on_sheet");
    expect(offerState(ROWS, NAMES.list[1])).toBe("new");
    expect(offerState(ROWS, NAMES.list[3])).toBe("needed");
    const list = html.slice(html.indexOf('data-names-list="list"'), html.indexOf('data-names-list="templates"'));
    expect(count(list, 'data-offer-state="needed"')).toBe(1);
    expect(count(list, 'role="checkbox"')).toBe(3);
    expect(text(list)).toContain("Testdrug Zeta Already needed on the sheet");
    expect(text(list)).toContain("Testdrug Alpha On the sheet, not ticked as needed");
    // Another strength of a drug is another name.
    expect(text(list)).toContain("Testdrug Listed test strength 1%");
    expect(text(list)).toContain("Testdrug Listed test strength 2%");
  });

  test("a template's drugs show only once the person picked the template, and none is picked to begin with", () => {
    const closed = html.slice(html.indexOf('data-names-list="templates"'), html.indexOf('data-names-list="earlier"'));
    expect(count(closed, 'data-template-picked="no"')).toBe(3);
    expect(count(closed, "data-offer=")).toBe(0);
    expect(text(closed)).not.toContain("Testdrug Only In Two");
    const picked = drawNames({ templates: new Set(["made_up_two", "made_up_bare"]) });
    const open = picked.slice(picked.indexOf('data-names-list="templates"'), picked.indexOf('data-names-list="earlier"'));
    expect(count(open, 'data-template-picked="yes"')).toBe(2);
    expect(text(open)).toContain("Testdrug Only In Two");
    expect(text(open)).not.toContain("Testdrug Listed");
    expect(text(open)).toContain("This template has no drug button from the drug list.");
  });

  test("earlier missions: a name and in how many missions, in the order of the names, and no amount", () => {
    const earlier = html.slice(html.indexOf('data-names-list="earlier"'));
    const words = text(earlier);
    expect(words).toContain("Testdrug Earlier named in 3 completed missions");
    expect(words).toContain("testdrug typed by hand named in 1 completed mission");
    expect(words.indexOf("Testdrug Earlier")).toBeLessThan(words.indexOf("testdrug typed by hand"));
    // The one number beside a name counts missions. No unit of a dose or of a count is drawn.
    expect(words).not.toMatch(/\b(mg|mcg|ml|ampoules|vials|testboxes)\b/);
    expect(text(drawNames({ load: { phase: "ready", names: { ...NAMES, earlier: { missions: 0, capped: false, names: [] } } } }))).toContain("No record of a completed mission names a drug yet.");
    expect(text(drawNames({ load: { phase: "ready", names: { ...NAMES, earlier: { ...NAMES.earlier, missions: 50, capped: true } } } }))).toContain("Only the newest 50 completed missions were read.");
  });

  test("no field takes a number and no line offers a quantity", () => {
    const open = drawNames({ templates: new Set(NAMES.templates.map((t) => t.key)) });
    // The only inputs are the boxes themselves.
    expect(count(open, '<input(?![^>]*type="checkbox")')).toBe(0);
    expect(count(open, 'type="(text|number|tel|search)"')).toBe(0);
    expect(count(open, "<select")).toBe(0);
    expect(count(open, "<textarea")).toBe(0);
    expect(text(open)).not.toMatch(/how many (are|to|you)|quantity|suggest|recommend|propose|bring \d/i);
  });

  test("Save waits for a tick; loading and failed say so", () => {
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-names-save|<button[^>]*data-names-save[^>]*disabled=""/);
    const ready = drawNames({ ticked: tickedAfter(new Map(), NAMES.list[1], true) });
    expect(ready).not.toMatch(/<button[^>]*disabled=""[^>]*data-names-save|<button[^>]*data-names-save[^>]*disabled=""/);
    expect(text(drawNames({ load: { phase: "loading" } }))).toContain("Loading the names…");
    const failed = drawNames({ load: { phase: "failed" } });
    expect(text(failed)).toContain("The names could not be loaded. Check the connection and try again.");
    expect(failed).toContain("data-names-failed");
    expect(text(drawNames({ problem: ["made-up refusal"] }))).toContain("made-up refusal");
  });
});

describe("what a ticked name sends: the sheet's own save, and never a number", () => {
  const AT = "2027-01-02T11:59:00.000Z";

  test("a new name becomes a new row with the Needed tick and nothing else", () => {
    const body = tickedNameSave(NAMES.list[1], ROWS, AT);
    expect(body).toEqual({
      rowId: null,
      add: { drugKey: "testdrug_listed", name: "Testdrug Listed", strength: "test strength 1%" },
      needed: { needed: true, neededAmount: null, neededNote: null, typedAt: AT, seen: null },
    });
    // The on-site part and the rest of the row are not sent: nothing is said about them.
    expect(Object.keys(body!).sort()).toEqual(["add", "needed", "rowId"]);
  });

  test("a name the sheet holds gets its tick, with what the row already says sent back as it stands", () => {
    const body = tickedNameSave(NAMES.list[0], ROWS, AT);
    expect(body).toEqual({
      rowId: ROWS[0].id,
      add: null,
      needed: { needed: true, neededAmount: null, neededNote: null, unit: null, typedAt: AT, seen: { needed: false, neededAmount: null, neededNote: null } },
    });
    const noted = [row({ id: "00000000-0000-4000-8000-000000000009", name: "Testdrug Noted", amountUnit: "testboxes", neededNote: "made-up earlier note" })];
    expect(tickedNameSave(offer("Testdrug Noted"), noted, AT)?.needed).toMatchObject({ needed: true, neededAmount: null, neededNote: "made-up earlier note", unit: "testboxes" });
  });

  test("a name that is needed already sends nothing", () => {
    expect(tickedNameSave(NAMES.list[3], ROWS, AT)).toBeNull();
  });

  test("no save built from a tick fills in a number, for any offer of any list on any sheet", () => {
    const offers = [...NAMES.list, ...NAMES.templates.flatMap((t) => t.drugs), ...NAMES.earlier.names];
    for (const rows of [[], ROWS, ROWS.map((r) => ({ ...r, needed: false, neededAmount: null }))]) {
      for (const o of offers) {
        const body = tickedNameSave(o, rows, AT);
        if (!body) continue;
        const sent = JSON.stringify(body);
        // No digit is sent as a value anywhere but in the time it was typed and in a row's id.
        expect(body.needed?.neededAmount ?? null).toBeNull();
        expect(body.onSite).toBeUndefined();
        expect(body.rest).toBeUndefined();
        expect(sent).not.toMatch(/"(amount|neededAmount)":\s*\d/);
      }
    }
  });

  test("the same name in two lists is one tick; unticking takes it away; a list name keeps its key", () => {
    let ticked: Ticked = new Map();
    ticked = tickedAfter(ticked, offer("Testdrug Alpha"), true);
    ticked = tickedAfter(ticked, NAMES.list[0], true);
    expect(ticked.size).toBe(1);
    expect(ticked.get(offerKey(NAMES.list[0]))?.drugKey).toBe("testdrug_alpha");
    // A later tick without a key does not take the key away.
    ticked = tickedAfter(ticked, offer("Testdrug Alpha"), true);
    expect(ticked.get(offerKey(NAMES.list[0]))?.drugKey).toBe("testdrug_alpha");
    ticked = tickedAfter(ticked, NAMES.list[1], true);
    expect(ticked.size).toBe(2);
    ticked = tickedAfter(ticked, offer("Testdrug Alpha"), false);
    expect([...ticked.keys()]).toEqual([offerKey(NAMES.list[1])]);
  });

  test("a saved row takes its place on the sheet, or is added to it", () => {
    const changed = { ...ROWS[0], needed: true };
    expect(rowsWith(ROWS, changed).map((r) => [r.id, r.needed])).toEqual(ROWS.map((r) => [r.id, r.id === ROWS[0].id ? true : r.needed]));
    const added = row({ id: "00000000-0000-4000-8000-000000000099", name: "Testdrug New" });
    expect(rowsWith(ROWS, added).map((r) => r.id)).toEqual([...ROWS.map((r) => r.id), added.id]);
  });
});

// ── The list to pack from ──────────────────────────────────────────────────────────────────

const formatWhen = (iso: string) => `when(${iso})`;
const drawList = (rows: DrugSheetRowView[] = ROWS, on = true) =>
  renderToStaticMarkup(withRecord(on, React.createElement(NeededListView, { mission: MISSION, rows, now: NOW, formatWhen, on: { print: noop, saveFile: noop, close: noop } })));
const drawSheet = (rows: DrugSheetRowView[] = ROWS) => renderToStaticMarkup(React.createElement(NeededListSheet, { mission: MISSION, rows, now: NOW, formatWhen }));

describe("Print or save the list: the page", () => {
  const html = drawList();
  const page = drawSheet();
  const shown = text(page);

  test("with the anesthesia record off the list draws nothing", () => {
    expect(drawList(ROWS, false)).toBe("");
  });

  test("it lists the rows ticked as needed and no other, in the sheet's own order", () => {
    expect(neededRows(ROWS).map((r) => r.name)).toEqual(["Testdrug Mid", "Testdrug Plenty", "Testdrug Zeta"]);
    expect(count(page, "data-needed-list-row=")).toBe(3);
    expect(shown).not.toContain("Testdrug Alpha");
    expect(shown.indexOf("Testdrug Mid")).toBeLessThan(shown.indexOf("Testdrug Plenty"));
    expect(shown.indexOf("Testdrug Plenty")).toBeLessThan(shown.indexOf("Testdrug Zeta"));
    // The order is the sheet's: a larger number does not move a row.
    const turned = [ROWS[3], ROWS[2], ROWS[1]];
    expect(neededRows(turned).map((r) => r.name)).toEqual(["Testdrug Zeta", "Testdrug Plenty", "Testdrug Mid"]);
  });

  test("the page says what it is, when the sheet stood so, and carries the record's line", () => {
    expect(shown).toContain("Needed drugs: Made-up Mission");
    expect(shown).toContain(`As the sheet stood on when(${NOW.toISOString()}).`);
    expect(shown).toContain("Every number here was typed by a person. The app works out one thing: on a row with both numbers, how many more are needed than are on site. Nothing is added up.");
    expect(shown).toContain(ANESTHESIA_BETA_NOTE);
    expect(shown).not.toMatch(/\bbeta\b/i);
    expect(text(html)).toContain("The list to pack from");
    for (const mark of ["data-needed-list-print", "data-needed-list-file", "data-needed-list-close"]) expect(html).toContain(mark);
    // The buttons are not part of what is printed.
    expect(page).not.toContain("<button");
  });

  test("a row shows what was typed, each value with who typed it and when", () => {
    const mid = text(page.slice(page.indexOf(`data-needed-list-row="${ROWS[1].id}"`), page.indexOf(`data-needed-list-row="${ROWS[2].id}"`)));
    expect(mid).toContain("Testdrug Mid test strength 9%");
    expect(mid).toContain("Needed · 900 testboxes · made-up needed note");
    expect(mid).toContain(`Made-up Keeper · when(${ago(2 * DAY)})`);
    expect(mid).toContain("Yes · 700 testboxes · made-up on-site note");
    expect(mid).toContain(`Made-up Counter · when(${ago(6 * DAY)})`);
    expect(mid).toContain("made-up row note");
    const zeta = text(page.slice(page.indexOf(`data-needed-list-row="${ROWS[3].id}"`)));
    expect(zeta).toContain("Needed · made-up: a few");
    expect(zeta).toContain("Not known");
  });

  test("the one figure worked out is short by, from the shared function, with the age of both numbers", () => {
    expect(shortBy(ROWS[1])).toBe(200);
    expect(shown).toContain("short by 200 testboxes · needed typed 2 days ago, on site typed 6 days ago");
    // One row carries the line: the row with more on site than needed and the row without numbers say nothing more.
    expect(count(page, "data-short-by")).toBe(1);
    expect(shortBy(ROWS[2])).toBeNull();
    expect(shortBy(ROWS[3])).toBeNull();
  });

  test("the page adds nothing up: no total, no count of rows, and no number that nobody typed but short by", () => {
    expect(shown).not.toMatch(/\b(total|sum|altogether|in all|rows?:)\b/i);
    expect(page).not.toContain("<tfoot");
    // Every number on the page: the typed ones, the one difference, the ages, and the digits of names and times.
    const typed = ["900", "700", "50", "5", "200"];
    const body = text(page.slice(page.indexOf("<tbody"), page.indexOf("</tbody>")))
      .replace(/when\([^)]*\)/g, " ")
      .replace(/test strength 9%/g, " ")
      .replace(/typed \d+ days? ago/g, " ");
    expect((body.match(/\d+/g) ?? []).sort()).toEqual([...typed].sort());
    // 900 + 5 needed, 700 + 50 on site: no such sum is anywhere.
    for (const sum of ["905", "750", "1655", "3"]) expect(shown.replace(/when\([^)]*\)/g, "")).not.toMatch(new RegExp(`\\b${sum}\\b`));
  });

  test("no patient, no case and no author of a record is on the page", () => {
    expect(shown).not.toMatch(/\b(patient|case|cases|record number|mrn|surgeon|signed by|charted by)\b/i);
    // The names on it are the accounts that typed the sheet's values.
    expect(count(page, "data-typed-by=")).toBe(5);
  });

  test("nothing is coloured or marked by a value or by its age", () => {
    const rowsHtml = page.slice(page.indexOf("<tbody"), page.indexOf("</tbody>"));
    expect(rowsHtml).not.toMatch(/text-(red|amber|yellow|orange|green|destructive|warning|success)|bg-(red|amber|yellow|orange|green)|<svg/);
    // The row typed 400 days ago and the row typed 30 minutes ago are drawn with the same classes.
    const classesOf = (id: string) => (rowsHtml.slice(rowsHtml.indexOf(`data-needed-list-row="${id}"`) - 80).match(/class="[^"]*"/g) ?? []).slice(0, 2).join(" ");
    expect(classesOf(ROWS[3].id)).toBe(classesOf(ROWS[2].id));
  });

  test("with no needed row the page says so and draws no table", () => {
    const none = drawSheet([ROWS[0]]);
    expect(text(none)).toContain("No row of the sheet is ticked as needed.");
    expect(none).not.toContain("<table");
  });
});

describe("Print or save the list: the file", () => {
  const cells = parseCsv(neededCsv(ROWS));

  test("a header and one record per needed row, in the sheet's order, with no line of totals", () => {
    expect(cells.length).toBe(4);
    expect(cells[0]).toEqual([...NEEDED_CSV_HEADER]);
    expect(cells.slice(1).map((r) => r[0])).toEqual(["Testdrug Mid", "Testdrug Plenty", "Testdrug Zeta"]);
    expect(neededCsv([ROWS[0]])).toBe(`${NEEDED_CSV_HEADER.join(",")}\r\n`);
  });

  test("a number and its unit are in columns of their own", () => {
    const head = [...NEEDED_CSV_HEADER];
    expect(head).toEqual(["Drug", "Strength", "Count unit", "Needed number", "Needed note", "Needed typed by", "Needed typed at (UTC)", "On site", "On site number", "On site note", "On site typed by", "On site typed at (UTC)", "Short by", "Note"]);
    const mid = Object.fromEntries(head.map((h, i) => [h, cells[1][i]]));
    expect(mid).toEqual({
      Drug: "Testdrug Mid",
      Strength: "test strength 9%",
      "Count unit": "testboxes",
      "Needed number": "900",
      "Needed note": "made-up needed note",
      "Needed typed by": "Made-up Keeper",
      "Needed typed at (UTC)": ago(2 * DAY),
      "On site": "Yes",
      "On site number": "700",
      "On site note": "made-up on-site note",
      "On site typed by": "Made-up Counter",
      "On site typed at (UTC)": ago(6 * DAY),
      "Short by": "200",
      Note: "made-up row note",
    });
    // A number cell holds digits and nothing else; the unit is never glued to it.
    for (const record of cells.slice(1)) for (const i of [3, 8, 12]) expect(record[i]).toMatch(/^\d*$/);
    // Where the shared function gives nothing, the cell is empty: not a zero.
    expect(cells[2][12]).toBe("");
    expect(cells[3][12]).toBe("");
    expect(cells[3][3]).toBe("");
  });

  test("the figure in Short by is the shared function's, row by row", () => {
    for (const r of neededRows(ROWS)) expect(neededCsvRecord(r)[12]).toBe(shortBy(r));
  });

  test("a typed name that starts with = + - or @ is never read as a formula", () => {
    const sly = ["=1+1", "+testdrug", "-testdrug", "@testdrug", '=HYPERLINK("http://example.test","x")'].map((name, i) =>
      row({ id: `00000000-0000-4000-8000-00000000010${i}`, name, needed: true, strength: "=2+2", amountUnit: "+box", neededNote: "@made-up", note: "-made-up", neededByName: "=Made-up" }),
    );
    const raw = neededCsv(sly);
    const read = parseCsv(raw).slice(1);
    for (const [i, record] of read.entries()) {
      // Every typed cell of the record begins with the apostrophe that makes it text.
      expect(record[0]).toBe(`'${sly[i].name}`);
      for (const at of [1, 2, 4, 5, 13]) expect(record[at].startsWith("'")).toBe(true);
    }
    // No cell of the file begins with a character a spreadsheet would run.
    for (const record of parseCsv(raw)) for (const cell of record) expect(cell).not.toMatch(/^\s*[=+\-@]/);
  });

  test("no patient, no case and no author of a record is in the file", () => {
    expect(NEEDED_CSV_HEADER.join(" ")).not.toMatch(/patient|case|record|mrn|surgeon|signed|charted/i);
    expect(NEEDED_CSV_HEADER.length).toBe(neededCsvRecord(ROWS[1]).length);
  });

  test("the file's name is made of letters and digits of the mission's name", () => {
    expect(neededCsvFileName("Made-up Mission / 2027 ../x")).toBe("needed-drugs-made-up-mission-2027-x.csv");
    expect(neededCsvFileName("…")).toBe("needed-drugs.csv");
  });
});

// ── Where the two open ─────────────────────────────────────────────────────────────────────

describe("on the sheet: who is shown which button", () => {
  const sheet = (may: SheetMove[]): DrugSheetResponse => ({ mission: { ...MISSION, completed: false }, keepers: "lead", may, rows: ROWS });
  const handlers: MissionDrugSheetViewProps["on"] = { retry: noop, filter: noop, edit: noop, addTyped: noop, change: noop, cancel: noop, save: noop, history: noop, keepers: noop, fromList: noop };
  const draw = (may: SheetMove[], over: Partial<MissionDrugSheetViewProps> = {}) =>
    renderToStaticMarkup(
      withRecord(
        true,
        React.createElement(MissionDrugSheetView, {
          mission: MISSION,
          load: { phase: "ready", sheet: sheet(may) },
          filter: "all",
          draft: null,
          busy: false,
          notice: null,
          history: null,
          now: NOW,
          formatWhen,
          on: handlers,
          names: { open: noop, panel: null },
          packing: { open: noop, list: null },
          ...over,
        }),
      ),
    );
  const PANEL = React.createElement("div", { "data-made-up-panel": true });
  const LIST = React.createElement("div", { "data-made-up-list": true });

  test("someone who keeps the sheet is offered Add names and Print or save the list", () => {
    const html = draw(["keep"]);
    expect(html).toContain("data-add-names");
    expect(html).toContain("data-pack-list");
    expect(text(html)).toContain("Add names");
    expect(text(html)).toContain("Print or save the list");
  });

  test("someone who only reads is offered the list and not Add names, and is never drawn the panel", () => {
    const html = draw([], { names: { open: noop, panel: PANEL }, packing: { open: noop, list: LIST } });
    expect(html).not.toContain("data-add-names");
    expect(html).not.toContain("data-made-up-panel");
    expect(html).toContain("data-pack-list");
    expect(html).toContain("data-made-up-list");
    expect(html).not.toContain("data-sheet-add");
  });

  test("the panel and the list are drawn where they are handed over, for someone who keeps the sheet", () => {
    const html = draw(["keep"], { names: { open: noop, panel: PANEL }, packing: { open: noop, list: LIST } });
    expect(html).toContain("data-made-up-panel");
    expect(html).toContain("data-made-up-list");
  });

  test("a page that is handed neither draws neither button: the sheet as it was", () => {
    const html = draw(["keep"], { names: undefined, packing: undefined });
    expect(html).not.toContain("data-add-names");
    expect(html).not.toContain("data-pack-list");
  });
});

describe("the new files", () => {
  const read = (file: string) => readFileSync(join(import.meta.dir, file), "utf8");

  test("every file that draws something asks the modules seam first", () => {
    for (const file of ["AddNamesView.tsx", "NeededListView.tsx"]) {
      expect({ file, asks: /useModule\(ANESTHESIA_RECORD_MODULE\)/.test(read(file)) }).toEqual({ file, asks: true });
    }
  });

  test("the panel and the list ask the server nothing themselves: the page's one file of calls does", () => {
    for (const file of ["AddNamesView.tsx", "NeededListView.tsx", "addNames.ts", "neededList.ts"]) {
      expect({ file, fetches: /\bfetch\(|\/api\//.test(read(file).replace(/\/\/.*$/gm, "")) }).toEqual({ file, fetches: false });
    }
  });

  test("the names are asked for only where Add names is drawn: one call, behind the server's answer that the caller keeps the sheet", () => {
    const page = read("MissionDrugSheetPage.tsx");
    expect((page.match(/\bloadDrugNames\(/g) ?? []).length).toBe(1);
    expect(page).toContain('const canKeep = sheet?.may.includes("keep") === true;');
    const effect = page.slice(page.indexOf("const namesOpen = names !== null;"), page.indexOf("loadDrugNames(mission.id)"));
    expect(effect).toContain("if (!on || !namesOpen || !canKeep) return;");
    // A reader's page is not even handed the button's part.
    expect(page).toContain("names={!canKeep ? undefined : {");
    // The view draws the button and the panel only inside what it draws for a keeper.
    const view = read("MissionDrugSheetView.tsx");
    const add = view.slice(view.indexOf("{canKeep && (\n              <div className=\"mt-4 flex flex-col gap-3\" data-sheet-add>"), view.indexOf("{props.packing && ("));
    expect(add).toContain("data-add-names");
    expect((view.match(/data-add-names/g) ?? []).length).toBe(1);
    expect(view).toContain("{canKeep ? (props.names?.panel ?? null) : null}");
  });

  test("a ticked name is saved through the sheet's own save and nothing else", () => {
    const page = read("MissionDrugSheetPage.tsx");
    const saveNames = page.slice(page.indexOf("const onSaveNames"), page.indexOf("const onKeepers"));
    expect(saveNames).toContain("tickedNameSave(");
    expect(saveNames).toContain("saveRow(mission.id, body)");
    expect(saveNames).not.toMatch(/addFromList|fetch\(/);
  });
});
