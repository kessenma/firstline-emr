// apps/web/components/anesthesia-settings/listsEditors.test.ts
//
// The admin's switch, the two list editors where they are mounted for a mission's lead, and the
// History, drawn without a browser (round 2, phase 6C). Made-up names only.
//
// What the server answers each caller in each state of the switch is held on the server
// (lib/anesthesia/round2.db.test.ts, "the lists' History and the admin's switch"). These tests
// hold that the screens draw only from that answer: an editor for a list the server named, the
// server's own sentence for a refused save, and no control for what stays with admins.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  LEADS_SWITCH_LINES,
  LEADS_SWITCH_OFF_UNTIL,
  LEADS_SWITCH_TITLE,
  LEADS_SWITCH_UNKNOWN,
  LISTS_ARE_SHARED,
  LISTS_LOCKED_KEPT,
  LISTS_SWITCHED_OFF,
  LIST_CHANGES_MAX,
  LIST_HISTORY_DEMO_NOTE,
  LIST_HISTORY_EMPTY,
  LIST_HISTORY_FAILED,
  LIST_HISTORY_NOTE,
  REMINDER_OPTIONS,
  STALE_SAVE_KEPT,
  adminHeldLines,
  drugDraftFrom,
  listsEditorsWhy,
  readListSaveRefusal,
  staleSaveWords,
  templateDraftFrom,
  type AnesthesiaListChangeRow,
  type CaseTemplateRow,
  type DrugListRow,
  type ListChangesAbout,
} from "@firstline/shared/anesthesia";
import { MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { AnesthesiaSettingsBody, LeadsEditListsCard } from "@/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsView";
import type { AnesthesiaSettingsViewModel } from "@/components/adminDashboard/sections/beta-features/anesthesia/AnesthesiaSettingsViewModel";
import { DrugForm, DrugListCard } from "@/components/adminDashboard/sections/beta-features/anesthesia/DrugListCard";
import { TemplateForm, TemplatesCard } from "@/components/adminDashboard/sections/beta-features/anesthesia/TemplatesCard";
import type { ListsEditorModel } from "@/components/adminDashboard/sections/beta-features/anesthesia/listsEditor";
import { DEMO_BLOCKED_ADMIN_PARTS, DEMO_SECTION_NOTE } from "@/lib/demo/adminSections";
import { LIST_HISTORY_FIRST, ListHistory, ListSaveProblem } from "./ListHistory";
import { ListsEditors, heldLinesShown, listsToEdit } from "./ListsEditors";

const LEAD = MISSION_ROLE_LABELS.anesthesia_lead;
const noop = () => undefined;
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const controls = (html: string) => html.match(/<(button|input|select|textarea)\b[^>]*>/g) ?? [];
const enabled = (html: string) => controls(html).filter((tag) => !/\sdisabled(=""|\s|>)/.test(tag));
const when = (iso: string) => iso.slice(0, 16).replace("T", " ");

const drug = (over: Partial<DrugListRow> = {}): DrugListRow => ({
  id: "d-1",
  key: "madeupcaine",
  name: "Madeupcaine",
  strengths: ["made-up strength"],
  unit: "ml",
  route: "Other",
  drugClass: null,
  controlled: false,
  antibiotic: false,
  active: true,
  position: 0,
  updatedById: null,
  updatedByName: "Made-up Admin",
  createdAt: "2027-01-01T08:00:00.000Z",
  updatedAt: "2027-01-02T10:05:00.000Z",
  ...over,
});

const template = (over: Partial<CaseTemplateRow> = {}): CaseTemplateRow => ({
  id: "t-1",
  key: "made-up-template",
  name: "Made-up template",
  technique: null,
  steps: ["anesthesia_start", "incision"],
  drugButtons: ["madeupcaine"],
  reminders: [],
  active: true,
  position: 0,
  updatedById: null,
  updatedByName: "Made-up Admin",
  createdAt: "2027-01-01T08:00:00.000Z",
  updatedAt: "2027-01-02T10:05:00.000Z",
  ...over,
});

const model = (over: Partial<ListsEditorModel> = {}): ListsEditorModel => ({
  demo: false,
  drugs: [drug()],
  templates: [template()],
  saveDrugs: async () => ({ ok: true }),
  savingDrugs: false,
  saveTemplates: async () => ({ ok: true }),
  savingTemplates: false,
  locked: null,
  history: { phase: "none" },
  ...over,
});

const AS_LEAD: ListChangesAbout = { as: "anesthesia_lead", mayChange: ["drug_list", "case_templates"], leadsMayChange: true };
const AS_ADMIN: ListChangesAbout = { as: "admin", mayChange: ["drug_list", "case_templates"], leadsMayChange: false };

const editors = (about: ListChangesAbout | null, over: Partial<ListsEditorModel> = {}) =>
  renderToStaticMarkup(React.createElement(ListsEditors, { about, model: model(over), organization: "Made-up clinic" }));

const line = (over: Partial<AnesthesiaListChangeRow>): AnesthesiaListChangeRow => ({
  id: "c-1",
  list: "drug_list",
  rowKey: "madeupcaine",
  change: "changed",
  before: null,
  after: null,
  byId: null,
  byName: "Made-up Admin",
  byAs: "admin",
  missionId: null,
  at: "2027-01-02T10:05:00.000Z",
  ...over,
});

describe("the editors on a mission's page, by what the server answered", () => {
  test("no answer (a member, a lead while the switch is off, anyone else): nothing is drawn, and every read-only line stays", () => {
    expect(editors(null)).toBe("");
    expect(listsToEdit(null)).toEqual([]);
    const lines = adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: "triage" });
    expect(heldLinesShown(lines, null).map((l) => l.key)).toEqual(["beta", "drug_list", "templates", "limit_table", "clearance"]);
    // An answer that names no list draws nothing either.
    expect(editors({ as: "anesthesia_lead", mayChange: [], leadsMayChange: true })).toBe("");
  });

  test("a lead while the switch is on: both lists as editors, said to be shared, with why they can change them", () => {
    const html = editors(AS_LEAD);
    const shown = text(html);
    expect(html).toContain('data-lists-as="anesthesia_lead"');
    expect(html).toContain('data-anesthesia-setting="drug-list"');
    expect(html).toContain('data-anesthesia-setting="templates"');
    expect(html).toContain("data-drug-add");
    expect(html).toContain("data-template-add");
    expect(shown).toContain(LISTS_ARE_SHARED);
    expect(shown).toContain(listsEditorsWhy("anesthesia_lead", "Made-up clinic"));
    expect(shown).toContain(LEAD.plural.toLowerCase());
    expect(enabled(html).length).toBeGreaterThan(4);
    // The lines an admin still holds stay; the two lists are no longer something to ask for.
    const lines = adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: "triage" });
    expect(heldLinesShown(lines, AS_LEAD).map((l) => l.key)).toEqual(["beta", "limit_table", "clearance"]);
  });

  test("an admin: the same two cards, and the sentence says they act as an admin", () => {
    const html = editors(AS_ADMIN);
    expect(html).toContain('data-lists-as="admin"');
    expect(text(html)).toContain(listsEditorsWhy("admin", "Made-up clinic"));
    expect(html).toContain("data-drug-add");
    expect(html).toContain("data-template-add");
  });

  test("only a list the server named is an editor", () => {
    const html = editors({ as: "anesthesia_lead", mayChange: ["drug_list"], leadsMayChange: true });
    expect(html).toContain('data-anesthesia-setting="drug-list"');
    expect(html).not.toContain('data-anesthesia-setting="templates"');
    const lines = adminHeldLines({ drugs: [], templates: [], limitTableId: null, clearanceRule: "triage" });
    expect(heldLinesShown(lines, { as: "anesthesia_lead", mayChange: ["drug_list"], leadsMayChange: true }).map((l) => l.key)).toEqual(["beta", "templates", "limit_table", "clearance"]);
  });

  test("what stays with admins has no control here: no limit table, no clearances, no Beta switch, no switch for leads", () => {
    const html = editors(AS_LEAD) + editors(AS_ADMIN);
    for (const part of ["clearance", "limit-table", "leads-edit-lists"]) expect(html).not.toContain(`data-anesthesia-setting="${part}"`);
    expect(html).not.toContain("data-leads-switch");
    expect(html).not.toContain("data-beta-feature");
    // The file mounts the two list cards and nothing else of the admin's settings.
    const source = readFileSync(join(import.meta.dir, "ListsEditors.tsx"), "utf8");
    const imported = [...source.matchAll(/from "@\/components\/adminDashboard\/[^"]*\/([A-Za-z]+)"/g)].map((m) => m[1]).sort();
    expect(imported).toEqual(["DrugListCard", "TemplatesCard", "listsEditor"]);
    const page = readFileSync(join(import.meta.dir, "MissionAnesthesiaSettingsPage.tsx"), "utf8");
    for (const name of ["LimitTableCard", "ClearanceSettingCard", "LeadsEditListsCard", "BetaFeatureRow", "org-profile"]) expect(`${name}: ${page.includes(name) || source.includes(name)}`).toBe(`${name}: false`);
  });

  test("on a demo the lists show and saving is said to be switched off there", () => {
    const html = editors(AS_ADMIN, { demo: true, drugs: [], templates: [] });
    const shown = text(html);
    expect(shown).toContain(DEMO_BLOCKED_ADMIN_PARTS["beta-features/drug-list"].description);
    expect(shown).toContain(DEMO_BLOCKED_ADMIN_PARTS["beta-features/templates"].description);
    expect(shown).toContain(DEMO_SECTION_NOTE);
    expect(html).not.toContain("data-drug-add");
    expect(html).not.toContain("data-template-add");
    expect(enabled(html)).toEqual([]);
  });
});

describe("the switch going off while an editor is open", () => {
  const off = readListSaveRefusal(403, { error: LISTS_SWITCHED_OFF, code: "lists_switch_off" });

  test("the refusal is the plan's sentence, and it locks", () => {
    expect(off).toEqual({ kind: "locked", message: "An admin has switched this off. Your change was not saved." });
  });

  test("the cards turn read-only: the sentence shows, and nothing can be added, edited or switched", () => {
    const html = editors(AS_LEAD, { locked: LISTS_SWITCHED_OFF });
    expect(html).toContain('data-lists-locked="yes"');
    expect(text(html).split(LISTS_SWITCHED_OFF).length - 1).toBe(2);
    expect(html).not.toContain("data-drug-add");
    expect(html).not.toContain("data-template-add");
    expect(controls(html).length).toBeGreaterThan(2);
    expect(enabled(html)).toEqual([]);
  });

  test("the open drug form keeps what was typed, as text that can be copied, and offers no save", () => {
    const draft = { ...drugDraftFrom(drug()), name: "Typed before it was switched off", strengths: "typed strength" };
    const html = renderToStaticMarkup(React.createElement(DrugForm, { draft, onChange: noop, onSave: noop, onCancel: noop, saving: false, errors: [], readOnly: true }));
    expect(html).toContain('data-read-only="yes"');
    expect(html).toContain('value="Typed before it was switched off"');
    expect(html).toContain('value="typed strength"');
    const inputs = controls(html).filter((tag) => tag.startsWith("<input") && !/type="checkbox"/.test(tag));
    expect(inputs).toHaveLength(2);
    // Read-only, not disabled: the text can still be selected and copied.
    for (const tag of inputs) expect(/\sreadOnly=""/.test(tag) && !/\sdisabled=""/.test(tag)).toBe(true);
    for (const tag of controls(html).filter((t) => t.startsWith("<select") || /type="checkbox"/.test(t))) expect(tag).toMatch(/\sdisabled=""/);
    expect(html).not.toContain("data-drug-save");
    expect(text(html)).toContain("Close");
    // With the problem beside it: the server's sentence and that the text is kept.
    const problem = text(renderToStaticMarkup(React.createElement(ListSaveProblem, { refusal: off, locked: LISTS_SWITCHED_OFF, formOpen: true })));
    expect(problem).toContain("An admin has switched this off. Your change was not saved.");
    expect(problem).toContain(LISTS_LOCKED_KEPT);
  });

  test("the open template form keeps what was set and offers no save", () => {
    const draft = { ...templateDraftFrom(template()), name: "Typed template name" };
    const html = renderToStaticMarkup(
      React.createElement(TemplateForm, { draft, drugs: [{ key: "madeupcaine", name: "Madeupcaine" }], onChange: noop, onSave: noop, onCancel: noop, saving: false, errors: [], readOnly: true }),
    );
    expect(html).toContain('data-read-only="yes"');
    expect(html).toContain('value="Typed template name"');
    expect(html).not.toContain("data-template-save");
    // Every control but the name (read-only text) and Close is off.
    const live = enabled(html);
    expect(live).toHaveLength(2);
    expect(live.some((tag) => /\sreadOnly=""/.test(tag))).toBe(true);
  });
});

describe("a save built on a row someone changed meanwhile", () => {
  const stale = readListSaveRefusal(409, { error: "Made-up Admin changed this since you opened it. Your change was not saved.", code: "changed_meanwhile", changedByName: "Made-up Admin", changedAt: "2027-01-02T10:05:00.000Z" });

  test("it says who changed it and when, and that what was typed is still there", () => {
    const shown = text(renderToStaticMarkup(React.createElement(ListSaveProblem, { refusal: stale, locked: null, formOpen: true, formatWhen: when })));
    expect(shown).toContain(staleSaveWords("Made-up Admin", "2027-01-02 10:05"));
    expect(shown).toContain("Made-up Admin changed this on 2027-01-02 10:05, after you opened it. Your change was not saved.");
    expect(shown).toContain(STALE_SAVE_KEPT);
    // From a switch in the list (no form open) the same refusal shows without the form's sentence.
    const noForm = text(renderToStaticMarkup(React.createElement(ListSaveProblem, { refusal: stale, locked: null, formOpen: false, formatWhen: when })));
    expect(noForm).toContain("Made-up Admin changed this on 2027-01-02 10:05");
    expect(noForm).not.toContain(STALE_SAVE_KEPT);
  });

  test("the form stays as it was typed and can still be changed: it is not locked", () => {
    const draft = { ...drugDraftFrom(drug()), name: "Typed while someone else saved" };
    const html = renderToStaticMarkup(React.createElement(DrugForm, { draft, onChange: noop, onSave: noop, onCancel: noop, saving: false, errors: [], readOnly: false }));
    expect(html).toContain('value="Typed while someone else saved"');
    expect(html).toContain('data-read-only="no"');
    expect(html).toContain("data-drug-save");
    expect(enabled(html)).toHaveLength(controls(html).length);
  });

  test("a fault the server found, and a save that got no answer, are shown as they are; nothing is shown after a saved row", () => {
    const invalid = text(renderToStaticMarkup(React.createElement(ListSaveProblem, { refusal: readListSaveRefusal(400, { details: ["Made-up fault."] }), locked: null, formOpen: true })));
    expect(invalid).toContain("Made-up fault.");
    expect(renderToStaticMarkup(React.createElement(ListSaveProblem, { refusal: readListSaveRefusal(0, null), locked: null, formOpen: true }))).toContain('data-list-problem="failed"');
    expect(renderToStaticMarkup(React.createElement(ListSaveProblem, { refusal: null, locked: null, formOpen: true }))).toBe("");
  });
});

describe("the two forms hold no dose, rate or total", () => {
  const labels = (html: string) => [...html.matchAll(/<label[^>]*>(?:<input[^>]*>)?<span>([^<]*)<\/span>/g)].map((m) => m[1].replace(/&#x27;/g, "'"));

  test("the drug form: a name, the strengths stocked, a unit, a route and two marks, nothing else", () => {
    const html = renderToStaticMarkup(React.createElement(DrugForm, { draft: drugDraftFrom(drug()), onChange: noop, onSave: noop, onCancel: noop, saving: false, errors: [], readOnly: false }));
    expect(labels(html)).toEqual([
      "Name",
      "Strengths stocked (as written on the ampoule, commas between)",
      "Unit it is usually written in",
      "Usual route",
      "Controlled drug (gets a line in the controlled-drug log)",
      "Antibiotic (counts for the reminder before incision)",
    ]);
    expect(html).not.toContain('type="number"');
    for (const label of labels(html)) expect(/\b(dose|rate|total|limit|maximum|per kg)\b/i.test(label)).toBe(false);
  });

  test("the template form: a name, a technique, steps, buttons that are drugs of the list, reminders, nothing else", () => {
    const drugs = [{ key: "madeupcaine", name: "Madeupcaine" }];
    const html = renderToStaticMarkup(
      React.createElement(TemplateForm, { draft: templateDraftFrom(template()), drugs, onChange: noop, onSave: noop, onCancel: noop, saving: false, errors: [], readOnly: false }),
    );
    expect(labels(html)).toEqual(["Name", "Technique it starts with", "Add a step", "Madeupcaine", ...REMINDER_OPTIONS.map((r) => r.label)]);
    expect(html).not.toContain('type="number"');
    // One field takes typed text: the name.
    expect(controls(html).filter((tag) => tag.startsWith("<input") && !/type="checkbox"/.test(tag))).toHaveLength(1);
    expect(controls(html).filter((tag) => tag.startsWith("<textarea"))).toHaveLength(0);
  });
});

describe("the History under a list", () => {
  const changes = [
    line({ id: "c-3", list: "case_templates", rowKey: "made-up-template", byName: "Made-up Lead", byAs: "anesthesia_lead", at: "2027-01-04T09:00:00.000Z", before: { name: "Made-up template", position: 1 }, after: { name: "Made-up template", position: 0 } }),
    line({ id: "c-2", byName: "Made-up Lead", byAs: "anesthesia_lead", at: "2027-01-03T09:00:00.000Z", before: { name: "Madeupcaine" }, after: { name: "Madeupcaine, renamed" } }),
    line({ id: "c-1", change: "added", after: { name: "Madeupcaine" } }),
  ];
  const history = (over: Partial<React.ComponentProps<typeof ListHistory>> = {}) =>
    renderToStaticMarkup(React.createElement(ListHistory, { list: "drug_list", state: { phase: "ready", changes }, defaultOpen: true, formatWhen: when, ...over }));

  test("a caller the server does not answer sees no History at all", () => {
    expect(history({ state: { phase: "none" } })).toBe("");
    expect(renderToStaticMarkup(React.createElement(DrugListCard, { vm: model() }))).not.toContain("data-list-history");
  });

  test("an admin's change and a lead's: what, who, in which capacity, when; newest first; this list's lines only", () => {
    const html = history();
    const shown = text(html);
    expect(shown).toContain("History (2)");
    expect(shown).toContain(LIST_HISTORY_NOTE);
    const lead = shown.indexOf(`Made-up Lead, as ${LEAD.label} · 2027-01-03 09:00`);
    const admin = shown.indexOf("Made-up Admin, as admin · 2027-01-02 10:05");
    expect(lead).toBeGreaterThan(-1);
    expect(admin).toBeGreaterThan(lead);
    expect(shown).toContain("Changed Madeupcaine, renamed");
    expect(shown).toContain("Name: Madeupcaine → Madeupcaine, renamed");
    expect(shown).toContain("Added Madeupcaine");
    expect(shown).not.toContain("Made-up template");
    expect([...html.matchAll(/data-list-change-as="([a-z_]+)"/g)].map((m) => m[1])).toEqual(["anesthesia_lead", "admin"]);
    // The templates' History holds the other line.
    const templates = text(history({ list: "case_templates" }));
    expect(templates).toContain("History (1)");
    expect(templates).toContain("Changed Made-up template");
    expect(templates).toContain("Place in the list: 2 → 1");
  });

  test("it starts closed: the title with its count and a button that says what it opens", () => {
    const html = history({ defaultOpen: false });
    expect(text(html)).toContain("History (2)");
    expect(html).toContain('aria-expanded="false"');
    expect(text(html)).not.toContain("Made-up Lead");
    expect(history()).toContain('aria-expanded="true"');
  });

  test("the cards carry it for a caller the server answers", () => {
    const state = { phase: "ready" as const, changes };
    expect(renderToStaticMarkup(React.createElement(DrugListCard, { vm: model({ history: state }) }))).toContain('data-list-history="drug_list"');
    expect(renderToStaticMarkup(React.createElement(TemplatesCard, { vm: model({ history: state }) }))).toContain('data-list-history="case_templates"');
    // A locked card still shows what was read before.
    expect(renderToStaticMarkup(React.createElement(DrugListCard, { vm: model({ history: state, locked: LISTS_SWITCHED_OFF }) }))).toContain('data-list-history="drug_list"');
  });

  test("nothing saved yet, a failed load, and the demo's note", () => {
    expect(text(history({ state: { phase: "ready", changes: [] } }))).toContain(LIST_HISTORY_EMPTY);
    expect(text(history({ state: { phase: "failed" } }))).toContain(LIST_HISTORY_FAILED);
    expect(text(history())).not.toContain(LIST_HISTORY_DEMO_NOTE);
    expect(text(history({ demo: true }))).toContain(LIST_HISTORY_DEMO_NOTE);
  });

  test("a long History shows its newest lines first and offers the rest", () => {
    const many = Array.from({ length: LIST_HISTORY_FIRST + 2 }, (_, i) => line({ id: `m-${i}`, change: "added", after: { name: `Made-up drug ${i}` } }));
    const html = history({ state: { phase: "ready", changes: many } });
    expect((html.match(/data-list-change=/g) ?? []).length).toBe(LIST_HISTORY_FIRST);
    expect(text(html)).toContain(`Show all ${LIST_HISTORY_FIRST + 2}`);
    expect(html).not.toContain("data-list-history-capped");
    // At the route's cap the History says that only the newest are shown.
    const capped = Array.from({ length: LIST_CHANGES_MAX }, (_, i) => line({ id: `k-${i}`, change: "added", after: { name: `Made-up drug ${i}` } }));
    expect(text(history({ state: { phase: "ready", changes: capped } }))).toContain(`The newest ${LIST_CHANGES_MAX} changes are shown.`);
  });
});

describe("the admin's card", () => {
  const vm = (over: Partial<AnesthesiaSettingsViewModel> = {}): AnesthesiaSettingsViewModel => ({
    loading: false,
    loadError: null,
    clearance: { rule: "triage", applied: true },
    limitChoice: null,
    setClearance: noop,
    savingClearance: false,
    chooseLimitTable: async () => null,
    savingLimitTable: false,
    ...model({ drugs: [], templates: [] }),
    leadsMayChange: false,
    setLeadsSwitch: noop,
    savingLeadsSwitch: false,
    ...over,
  });
  const card = (over: Partial<AnesthesiaSettingsViewModel> = {}) => renderToStaticMarkup(React.createElement(LeadsEditListsCard, { vm: vm(over) }));
  const theSwitch = (html: string) => (html.match(/<button[^>]*role="switch"[^>]*>/g) ?? [])[0] ?? "";

  test("off until switched on, with what a lead can then change, what stays with admins, and that every change is kept", () => {
    const html = card();
    const shown = text(html);
    expect(html).toContain('data-leads-switch="off"');
    expect(shown).toContain(LEADS_SWITCH_TITLE);
    expect(shown).toContain(`${LEAD.plural} can change the drug list and the case templates`);
    expect(shown).toContain(LEADS_SWITCH_OFF_UNTIL);
    for (const one of LEADS_SWITCH_LINES) expect(shown).toContain(one.text);
    for (const kept of ["the local anesthetic limit table", "the clearances needed before surgery", "the Beta switch"]) expect(shown).toContain(kept);
    expect(shown).toContain("kept with who made it and when");
    expect(theSwitch(html)).toMatch(/aria-checked="false"/);
    expect(theSwitch(html)).not.toMatch(/\sdisabled=""/);
    // A lead is a mark on a person, never a kind of account; nobody is vouched for.
    for (const word of [/user type/i, /account type/i, /\brole\b/i, /licen[sc]ed/i, /verified/i, /certified/i, /qualified to/i]) expect(word.test(shown)).toBe(false);
  });

  test("on: the switch shows it; while it is not known, the switch cannot be moved and the card says so", () => {
    const on = card({ leadsMayChange: true });
    expect(on).toContain('data-leads-switch="on"');
    expect(theSwitch(on)).toMatch(/aria-checked="true"/);
    const unknown = card({ leadsMayChange: null });
    expect(unknown).toContain('data-leads-switch="unknown"');
    expect(theSwitch(unknown)).toMatch(/\sdisabled=""/);
    expect(text(unknown)).toContain(LEADS_SWITCH_UNKNOWN);
    expect(theSwitch(card({ savingLeadsSwitch: true }))).toMatch(/\sdisabled=""/);
  });

  test("on a demo the card and its words show, the switch cannot be moved, and it says saving is switched off there", () => {
    const html = card({ demo: true });
    const shown = text(html);
    for (const one of LEADS_SWITCH_LINES) expect(shown).toContain(one.text);
    expect(shown).toContain(DEMO_BLOCKED_ADMIN_PARTS["beta-features/leads-edit-lists"].description);
    expect(shown).toContain(DEMO_SECTION_NOTE);
    expect(enabled(html)).toEqual([]);
  });

  test("it sits with the admin's settings, above the two lists it is about", () => {
    const html = renderToStaticMarkup(React.createElement(AnesthesiaSettingsBody, { vm: vm() }));
    expect([...html.matchAll(/data-anesthesia-setting="([a-z-]+)"/g)].map((m) => m[1])).toEqual(["clearance", "limit-table", "leads-edit-lists", "drug-list", "templates"]);
    // The heading carries the record's badge, by its own word.
    expect(html).toMatch(/data-beta-badge[^>]*>In review</);
  });
});
