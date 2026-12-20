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
  LIMITS_DIFFER,
  OWN_LIST_IN_USE,
  PUBLISHED_TABLES,
  TEMPLATES,
  rowText,
  type CaseTemplateRow,
  type DrugListRow,
  type LimitTableChoiceRow,
} from "@firstline/shared/anesthesia";
import type { AnesthesiaSettingsViewModel } from "./AnesthesiaSettingsViewModel";
import { whoAndWhen } from "./AnesthesiaSettingsViewModel";
import { DrugListCard } from "./DrugListCard";
import { LimitTableCard } from "./LimitTableCard";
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
  clearance: { rule: "triage", applied: true },
  limitChoice: null,
  drugs: [],
  templates: [],
  setClearance: () => {},
  savingClearance: false,
  chooseLimitTable: async () => null,
  savingLimitTable: false,
  saveDrugs: async () => true,
  savingDrugs: false,
  saveTemplates: async () => true,
  savingTemplates: false,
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

describe("who and when", () => {
  test("reads as a name and a time, or nothing", () => {
    expect(whoAndWhen("Made-up Admin", "2026-03-03T10:00:00.000Z")).toMatch(/^Made-up Admin, .*2026/);
    expect(whoAndWhen(null, "2026-03-03T10:00:00.000Z")).toMatch(/2026/);
    expect(whoAndWhen("Made-up Admin", null)).toBeNull();
    expect(whoAndWhen("Made-up Admin", "not a time")).toBeNull();
  });
});
