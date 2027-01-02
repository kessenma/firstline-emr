// components/adminDashboard/sections/beta-features/anesthesia/anesthesiaSettings.test.ts
// What the admin's anesthesia settings say, read from their rendered text: the limit-table
// choice, the drug list and the templates. Made-up names only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  BUILT_IN_IN_USE,
  CHECK_DOES_NOT,
  CHECK_NOT_ADVICE,
  DRUG_LIST,
  LIMIT_CHOICE_UNCHANGED,
  LIMITS_DIFFER,
  NO_ANTIBIOTIC_ON_LIST,
  OWN_LIST_IN_USE,
  PUBLISHED_TABLES,
  TEMPLATES,
  rowText,
  type CaseTemplateRow,
  type DrugListRow,
  type LimitTableChoiceRow,
} from "@firstline/shared/anesthesia";
import {
  ALWAYS_ON_IN_DEMO_NOTE,
  ANESTHESIA_BETA_NOTE,
  ANESTHESIA_RECORD_FEATURE,
  ANESTHESIA_BADGE_LABEL,
  BETA_BADGE_LABEL,
  BETA_FEATURES,
  type BetaFeatureState,
} from "@firstline/shared/beta-features";
import { DEMO_BLOCKED_ADMIN_PARTS, DEMO_SECTION_NOTE } from "@/lib/demo/adminSections";
import { BetaFeatureRow, betaFeaturesIntro, demoSwitchLine } from "../BetaFeatureRow";
import { AnesthesiaSettingsBody, ClearanceSettingCard } from "./AnesthesiaSettingsView";
import type { AnesthesiaSettingsViewModel } from "./AnesthesiaSettingsViewModel";
import { whoAndWhen } from "./AnesthesiaSettingsViewModel";
import { DrugListCard } from "./DrugListCard";
import { LimitTableCard, readLimitTablePick } from "./LimitTableCard";
import { TemplatesCard } from "./TemplatesCard";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const vm = (over: Partial<AnesthesiaSettingsViewModel> = {}): AnesthesiaSettingsViewModel => ({
  loading: false,
  loadError: null,
  demo: false,
  clearance: { rule: "triage", applied: true },
  limitChoice: null,
  drugs: [],
  templates: [],
  setClearance: () => {},
  savingClearance: false,
  chooseLimitTable: async () => null,
  savingLimitTable: false,
  saveDrugs: async () => ({ ok: true as const }),
  savingDrugs: false,
  saveTemplates: async () => ({ ok: true as const }),
  savingTemplates: false,
  locked: null,
  history: { phase: "none" },
  leadsMayChange: false,
  setLeadsSwitch: () => {},
  savingLeadsSwitch: false,
  ...over,
});

const drug = (over: Partial<DrugListRow> = {}): DrugListRow => ({
  id: "d-1",
  key: "madeupcaine",
  name: "Madeupcaine",
  strengths: ["0.5%"],
  unit: "mg",
  route: "Spinal",
  drugClass: null,
  controlled: false,
  antibiotic: false,
  active: true,
  position: 0,
  updatedById: null,
  updatedByName: "Made-up Admin",
  createdAt: "2026-03-03T10:00:00.000Z",
  updatedAt: "2026-03-03T10:00:00.000Z",
  ...over,
});

const render = (component: React.FC<{ vm: AnesthesiaSettingsViewModel }>, model: AnesthesiaSettingsViewModel) =>
  renderToStaticMarkup(React.createElement(component, { vm: model }));

describe("the limit-table choice", () => {
  test("says published limits differ, and that it is a check, not advice", () => {
    const shown = text(render(LimitTableCard, vm()));
    expect(shown).toContain(LIMITS_DIFFER);
    expect(shown).toContain(CHECK_NOT_ADVICE);
    for (const line of CHECK_DOES_NOT) expect(shown).toContain(line);
  });

  test("every number of a published table has its source beside it", () => {
    const html = render(LimitTableCard, vm());
    for (const table of PUBLISHED_TABLES) {
      const block = html.split(`data-limit-table="${table.id}"`)[1].split("data-limit-table=")[0];
      const rows = block.split("<tr").slice(2);
      const lines = table.rows.flatMap((r) => rowText(r));
      expect(rows).toHaveLength(lines.length);
      rows.forEach((row, i) => {
        expect(text(row)).toContain(lines[i]);
        expect(text(row)).toContain(table.source);
      });
      expect(block).toContain(table.sourceUrl ?? "");
      for (const note of table.notes) expect(text(block)).toContain(note);
    }
  });

  test("nobody picked yet: the check is off, and says so", () => {
    const html = render(LimitTableCard, vm());
    expect(text(html)).toContain("Nobody has picked a table yet: the check is off.");
    const off = html.split('data-limit-table="off"')[1].split("data-limit-table=")[0];
    expect(off).toContain('checked=""');
    expect(text(off)).toContain("In use");
  });

  test("who picked and when", () => {
    const choice: LimitTableChoiceRow = {
      id: "c-1",
      tableId: "statpearls",
      ownRows: [],
      pickedById: "u-1",
      pickedByName: "Made-up Admin",
      pickedAt: "2026-03-03T10:00:00.000Z",
    };
    const html = render(LimitTableCard, vm({ limitChoice: choice }));
    expect(text(html)).toContain(`Picked by ${whoAndWhen("Made-up Admin", choice.pickedAt)}.`);
    const picked = html.split('data-limit-table="statpearls"')[1].split("data-limit-table=")[0];
    expect(text(picked)).toContain("In use");
    expect(html.split('data-limit-table="off"')[1].split("data-limit-table=")[0]).not.toContain("In use");
  });

  test("the organization's own rows are shown as typed", () => {
    const choice: LimitTableChoiceRow = {
      id: "c-2",
      tableId: "own",
      ownRows: [{ name: "Madeupcaine", mgPerKg: "2,5", maxMg: "175", epiMgPerKg: "", epiMaxMg: "" }],
      pickedById: null,
      pickedByName: null,
      pickedAt: "2026-03-03T10:00:00.000Z",
    };
    // The saved rows reach the form through an effect, which a static render does not run:
    // check the choice itself is marked, and that the form offers rows.
    const html = render(LimitTableCard, vm({ limitChoice: choice }));
    const own = html.split('data-limit-table="own"')[1];
    expect(text(own)).toContain("In use");
    expect(text(own)).toContain("Add a row");
    expect(text(own)).toContain("The numbers are kept as typed.");
  });

  test("the card proposes no dose", () => {
    expect(text(render(LimitTableCard, vm()))).not.toMatch(/recommended|suggested|give \d/i);
  });

  test("a saved own row that can no longer be read (2,500: 2.5 or 2500?) is named, not dropped quietly", () => {
    const choice: LimitTableChoiceRow = {
      id: "c-3",
      tableId: "own",
      ownRows: [
        { name: "Madeupcaine", mgPerKg: "", maxMg: "2,500", epiMgPerKg: "", epiMaxMg: "" },
        { name: "Othercaine", mgPerKg: "", maxMg: "175", epiMgPerKg: "", epiMaxMg: "" },
      ],
      pickedById: null,
      pickedByName: null,
      pickedAt: "2026-03-03T10:00:00.000Z",
    };
    const own = text(render(LimitTableCard, vm({ limitChoice: choice })).split('data-limit-table="own"')[1]);
    expect(own).toContain("Madeupcaine: this row of your own table can't be read");
    expect(own).toContain("madeupcaine is not checked");
  });

  test("nothing chosen: Save is off and says why, so a stray click leaves no row", () => {
    const untouched = render(LimitTableCard, vm());
    expect(untouched).toMatch(/<button[^>]*\sdisabled=""[^>]*data-limit-table-save|<button[^>]*data-limit-table-save[^>]*\sdisabled=""/);
    expect(text(untouched)).toContain(LIMIT_CHOICE_UNCHANGED);
    expect(readLimitTablePick("off", [], null)).toEqual({ ok: false, errors: [LIMIT_CHOICE_UNCHANGED], unchanged: true });
    const inUse = { tableId: "statpearls" as const, ownRows: [] };
    expect(readLimitTablePick("statpearls", [], inUse)).toMatchObject({ ok: false, unchanged: true });
  });

  test("a table that is not in use is sent; switching off after a pick is sent too", () => {
    expect(readLimitTablePick("load_calc", [], null)).toEqual({ ok: true, value: { id: null, tableId: "load_calc", ownRows: [] } });
    expect(readLimitTablePick("off", [], { tableId: "load_calc", ownRows: [] })).toEqual({
      ok: true,
      value: { id: null, tableId: null, ownRows: [] },
    });
  });

  test("our own table is never sent empty: blank rows do not count, and a row must be readable", () => {
    const blank = { name: "", mgPerKg: "", maxMg: "", epiMgPerKg: "", epiMaxMg: "" };
    const row = { ...blank, name: "Madeupcaine", mgPerKg: "2,5" };
    expect(readLimitTablePick("own", [], null)).toEqual({ ok: false, errors: ["Add at least one row to your own table."] });
    expect(readLimitTablePick("own", [blank, { ...blank, name: "  " }], null)).toEqual({
      ok: false,
      errors: ["Add at least one row to your own table."],
    });
    expect(readLimitTablePick("own", [{ ...blank, name: "Madeupcaine" }], null)).toMatchObject({ ok: false });
    expect(readLimitTablePick("own", [blank, row], null)).toEqual({ ok: true, value: { id: null, tableId: "own", ownRows: [row] } });
    expect(readLimitTablePick("own", [row], { tableId: "own", ownRows: [row] })).toMatchObject({ ok: false, unchanged: true });
  });
});

describe("the drug list", () => {
  test("empty: the built-in draft list is used, and the card says so and shows it", () => {
    const html = render(DrugListCard, vm());
    const shown = text(html);
    expect(html).toContain('data-drug-list-state="built-in"');
    expect(shown).toContain(BUILT_IN_IN_USE);
    for (const d of DRUG_LIST) expect(shown).toContain(d.name);
    expect(shown).toContain("Add a drug");
    expect(shown).toContain("Start from the built-in list");
  });

  test("own rows: listed with strengths, unit, route, marks, who changed them, and a switch", () => {
    const html = render(
      DrugListCard,
      vm({ drugs: [drug(), drug({ id: "d-2", key: "samplecillin", name: "Samplecillin", strengths: [], unit: "g", route: "IV", antibiotic: true, active: false })] }),
    );
    const shown = text(html);
    expect(html).toContain('data-drug-list-state="own"');
    expect(shown).toContain(OWN_LIST_IN_USE);
    expect(shown).not.toContain("Start from the built-in list");
    const first = text(html.split('data-drug="madeupcaine"')[1].split("</tr>")[0]);
    expect(first).toContain("Madeupcaine 0.5% mg Spinal none Made-up Admin");
    expect(first).toContain("On");
    const second = html.split('data-drug="samplecillin"')[1].split("</tr>")[0];
    expect(text(second)).toContain("none listed g IV Antibiotic");
    expect(text(second)).toContain("Off");
    expect(second).toContain('aria-label="Samplecillin: switched off"');
  });

  test("no dose, range or limit column anywhere", () => {
    for (const model of [vm(), vm({ drugs: [drug()] })]) {
      const shown = text(render(DrugListCard, model));
      expect(shown).not.toMatch(/\bmax\b|\bmin\b|per kg|range/i);
      expect(shown).toContain("it holds no dose and no limit");
    }
  });

  test("an own list with no drug marked as an antibiotic says the reminder cannot clear, in one plain line", () => {
    const html = render(DrugListCard, vm({ drugs: [drug()] }));
    expect(html.match(/data-drug-list-no-antibiotic/g)).toHaveLength(1);
    expect(text(html)).toContain(NO_ANTIBIOTIC_ON_LIST);
    // Plain words: not an alert, no warning colour.
    const line = html.split("data-drug-list-no-antibiotic")[0].split("<p").pop() ?? "";
    expect(line).not.toMatch(/role="alert"|red|amber|yellow|destructive/);
    // Nothing is marked for the admin: the row still says it has no marks.
    expect(text(html.split('data-drug="madeupcaine"')[1].split("</tr>")[0])).toContain("Spinal none");
  });

  test("the line is gone once a drug that is offered is marked, and is back when that drug is switched off", () => {
    const marked = drug({ id: "d-2", key: "samplecillin", name: "Samplecillin", unit: "g", route: "IV", antibiotic: true });
    expect(text(render(DrugListCard, vm({ drugs: [drug(), marked] })))).not.toContain(NO_ANTIBIOTIC_ON_LIST);
    expect(text(render(DrugListCard, vm({ drugs: [drug(), { ...marked, active: false }] })))).toContain(NO_ANTIBIOTIC_ON_LIST);
  });

  test("no line while the built-in list is in use, or when no template in use has the antibiotic reminder", () => {
    expect(text(render(DrugListCard, vm()))).not.toContain(NO_ANTIBIOTIC_ON_LIST);
    const quiet = { id: "t-1", key: "hand_block", name: "Made-up hand block", reminders: ["round_overdue"], active: true } as unknown as CaseTemplateRow;
    expect(text(render(DrugListCard, vm({ drugs: [drug()], templates: [quiet] })))).not.toContain(NO_ANTIBIOTIC_ON_LIST);
    const reminding = { ...quiet, reminders: ["antibiotic_before_incision"] } as unknown as CaseTemplateRow;
    expect(text(render(DrugListCard, vm({ drugs: [drug()], templates: [reminding] })))).toContain(NO_ANTIBIOTIC_ON_LIST);
  });
});

describe("the templates", () => {
  test("empty: the five built-in drafts are used, and the card says so and shows them", () => {
    const html = render(TemplatesCard, vm());
    const shown = text(html);
    expect(html).toContain('data-templates-state="built-in"');
    expect(shown).toContain(BUILT_IN_IN_USE);
    expect(html.match(/data-template="/g)?.length).toBe(TEMPLATES.length);
    for (const t of TEMPLATES) expect(shown).toContain(t.name);
    expect(shown).toContain("Start from the built-in templates");
    // The built-in ones can't be switched or edited before they are saved.
    expect(html).not.toContain('role="switch"');
  });

  test("own rows: steps in order, drug buttons by name, reminders, a switch", () => {
    const row = {
      id: "t-1",
      key: "hand_block",
      name: "Made-up hand block",
      technique: "Nerve block",
      steps: ["anesthesia_start", "incision", "anesthesia_end"],
      drugButtons: ["madeupcaine", "gone_drug"],
      reminders: ["round_overdue"],
      active: true,
      position: 0,
      updatedById: null,
      updatedByName: "Made-up Admin",
      createdAt: "2026-03-03T10:00:00.000Z",
      updatedAt: "2026-03-03T10:00:00.000Z",
    } as CaseTemplateRow;
    const html = render(TemplatesCard, vm({ templates: [row], drugs: [drug()] }));
    const shown = text(html);
    expect(html).toContain('data-templates-state="own"');
    expect(shown).toContain(OWN_LIST_IN_USE);
    expect(shown).toContain("Steps: Anesthesia start → Incision → Anesthesia end");
    expect(shown).toContain("Drug buttons: Madeupcaine · gone_drug");
    expect(shown).toContain("Reminders: A round is overdue");
    expect(shown).toContain("Last changed: Made-up Admin");
    expect(html).toContain('aria-label="Made-up hand block: offered"');
    expect(shown).not.toContain("Start from the built-in templates");
  });

  test("a template holds no dose and charts nothing by itself", () => {
    const shown = text(render(TemplatesCard, vm()));
    expect(shown).toContain("It holds no dose and charts nothing by itself.");
    expect(shown).not.toMatch(/\bmg\b|\bmcg\b|\bml\b/);
  });
});

describe("the beta mark on the admin screens", () => {
  test("the settings carry the badge beside their heading, with the agreed sentence", () => {
    const html = render(AnesthesiaSettingsBody, vm());
    const heading = html.split("Anesthesia record: settings")[1].slice(0, 600);
    expect(heading).toContain("data-beta-badge");
    expect(html).toContain(`title="${ANESTHESIA_BETA_NOTE}"`);
    expect(html.match(/data-beta-badge/g)).toHaveLength(1);
    // All four parts are under it.
    for (const part of ["clearance", "limit-table", "drug-list", "templates"]) {
      expect(html).toContain(`data-anesthesia-setting="${part}"`);
    }
  });

  test("the Anesthesia record row carries the same badge beside its name, as on the phone", () => {
    const anesthesia: BetaFeatureState = {
      ...BETA_FEATURES.find((f) => f.key === ANESTHESIA_RECORD_FEATURE)!,
      enabled: true,
      changedAt: "2026-12-20T03:00:00.000Z",
      changedById: null,
      changedByName: "Made-up Admin",
    };
    const row = (feature: BetaFeatureState, demo = false) =>
      renderToStaticMarkup(React.createElement(BetaFeatureRow, { feature, demo, waiting: false, onChange: () => {} }));
    for (const html of [row(anesthesia), row({ ...anesthesia, enabled: false, changedAt: null }), row(anesthesia, true)]) {
      // Beside the name: inside the same line as the title, before the description.
      const name = html.split("data-beta-feature-name")[1].split(anesthesia.description)[0];
      expect(name).toContain("Anesthesia record");
      expect(name.match(/data-beta-badge/g)).toHaveLength(1);
      expect(text(name)).toContain(ANESTHESIA_BADGE_LABEL);
      expect(text(name)).not.toContain(BETA_BADGE_LABEL);
      expect(name).toContain(`title="${ANESTHESIA_BETA_NOTE}"`);
      expect(html.match(/data-beta-badge/g)).toHaveLength(1);
    }
    // A beta feature without a sentence of its own gets the word alone, never the anesthesia one.
    const other = row({ ...anesthesia, key: "something_else", title: "Something else" });
    expect(other.match(/data-beta-badge/g)).toHaveLength(1);
    expect(other).not.toContain(ANESTHESIA_BETA_NOTE);
  });
});

describe("on a demo", () => {
  const feature = (over: Partial<BetaFeatureState> = {}): BetaFeatureState => ({
    ...BETA_FEATURES.find((f) => f.key === ANESTHESIA_RECORD_FEATURE)!,
    enabled: true,
    changedAt: "2026-12-20T03:00:00.000Z",
    changedById: null,
    changedByName: null,
    ...over,
  });
  const row = (demo: boolean, over: Partial<BetaFeatureState> = {}) =>
    renderToStaticMarkup(React.createElement(BetaFeatureRow, { feature: feature(over), demo, waiting: false, onChange: () => {} }));
  const controls = (html: string) => html.match(/<(button|input|select|textarea)\b[^>]*>/g) ?? [];
  const enabledControls = (html: string) => controls(html).filter((tag) => !/\sdisabled(=""|\s|>)/.test(tag));

  test("the anesthesia switch is on, locked, and says why in one line", () => {
    const html = row(true);
    const shown = text(html);
    expect(shown).toContain(ALWAYS_ON_IN_DEMO_NOTE);
    expect(ALWAYS_ON_IN_DEMO_NOTE).toBe("Always on in the demo.");
    expect(shown).not.toContain("Switched on");
    const [toggle] = html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [];
    expect(toggle).toContain('aria-checked="true"');
    expect(toggle).toMatch(/\sdisabled=""/);
    expect(html).toContain('data-beta-feature-locked="yes"');
  });

  test("a feature the demo does not have on would be locked too, with the demo's usual sentence", () => {
    expect(demoSwitchLine({ key: ANESTHESIA_RECORD_FEATURE, enabled: true })).toBe(ALWAYS_ON_IN_DEMO_NOTE);
    expect(demoSwitchLine({ key: "something_else", enabled: true })).toBe(DEMO_SECTION_NOTE);
    expect(demoSwitchLine({ key: ANESTHESIA_RECORD_FEATURE, enabled: false })).toBe(DEMO_SECTION_NOTE);
    expect(row(true, { enabled: false })).toMatch(/<button[^>]*role="switch"[^>]*\sdisabled=""/);
  });

  test("the lines above the list leave out switching: nobody can switch anything on a demo", () => {
    const onDemo = betaFeaturesIntro(true);
    expect(onDemo).toBe("These features are built but still being tried.");
    expect(onDemo).not.toMatch(/switch/i);
    const elsewhere = betaFeaturesIntro(false);
    expect(elsewhere.startsWith(onDemo)).toBe(true);
    expect(elsewhere).toContain("Each one is off until you switch it on");
    expect(elsewhere).toContain("nothing already recorded is removed.");
  });

  test("on an organization's server the row is as before: who switched it, and a switch that moves", () => {
    const html = row(false, { changedByName: "Made-up Admin" });
    const shown = text(html);
    expect(shown).toContain("Switched on by Made-up Admin");
    expect(shown).not.toContain(ALWAYS_ON_IN_DEMO_NOTE);
    expect(html).not.toContain("data-beta-feature-locked");
    expect((html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [])[0]).not.toMatch(/\sdisabled=""/);
    expect(text(row(false, { enabled: false, changedAt: null }))).toContain("Never switched on.");
  });

  test("the clearance setting is shown without its choices", () => {
    const html = render(ClearanceSettingCard, vm({ demo: true, clearance: { rule: "triage", applied: true } }));
    const shown = text(html);
    expect(shown).toContain("Clearances needed before surgery");
    expect(shown).toContain(DEMO_BLOCKED_ADMIN_PARTS["beta-features/clearance-setting"].description);
    expect(shown).toContain(DEMO_SECTION_NOTE);
    expect(controls(html)).toHaveLength(0);
    // Off a demo the three choices are there.
    expect(render(ClearanceSettingCard, vm()).match(/type="radio"/g)).toHaveLength(3);
  });

  test("the drug list is shown; adding, editing and switching off are not offered", () => {
    const html = render(DrugListCard, vm({ demo: true }));
    const shown = text(html);
    expect(shown).toContain(BUILT_IN_IN_USE);
    for (const d of DRUG_LIST) expect(shown).toContain(d.name);
    expect(shown).toContain(DEMO_BLOCKED_ADMIN_PARTS["beta-features/drug-list"].description);
    expect(shown).toContain(DEMO_SECTION_NOTE);
    expect(shown).not.toContain("Add a drug");
    expect(shown).not.toContain("Start from the built-in list");
    expect(controls(html)).toHaveLength(0);
    // Rows a server already holds stay readable, with nothing that can be moved.
    const own = render(DrugListCard, vm({ demo: true, drugs: [drug()] }));
    expect(text(own)).toContain("Madeupcaine");
    expect(controls(own).length).toBeGreaterThan(0);
    expect(enabledControls(own)).toEqual([]);
  });

  test("the templates are shown; adding, editing and switching off are not offered", () => {
    const html = render(TemplatesCard, vm({ demo: true }));
    const shown = text(html);
    expect(shown).toContain(BUILT_IN_IN_USE);
    for (const t of TEMPLATES) expect(shown).toContain(t.name);
    expect(shown).toContain(DEMO_BLOCKED_ADMIN_PARTS["beta-features/templates"].description);
    expect(shown).toContain(DEMO_SECTION_NOTE);
    expect(shown).not.toContain("Add a template");
    expect(shown).not.toContain("Start from the built-in templates");
    expect(controls(html)).toHaveLength(0);
  });

  test("the limit table can still be picked: its choices and its save button are there", () => {
    const html = render(LimitTableCard, vm({ demo: true }));
    expect(text(html)).not.toContain(DEMO_SECTION_NOTE);
    expect(html).toContain("data-limit-table-save");
    expect(enabledControls(html).length).toBeGreaterThan(3);
  });
});

describe("who and when", () => {
  test("reads as a name and a time, or nothing", () => {
    expect(whoAndWhen("Made-up Admin", "2026-03-03T10:00:00.000Z")).toMatch(/^Made-up Admin, .*2026/);
    expect(whoAndWhen(null, "2026-03-03T10:00:00.000Z")).toMatch(/2026/);
    expect(whoAndWhen("Made-up Admin", null)).toBeNull();
    expect(whoAndWhen("Made-up Admin", "not a time")).toBeNull();
  });
});
