// apps/web/components/ui/lead-label.test.ts
// A lead's label after a name: the chip itself, and the Theatre list's people rail, which gets
// its labels from the mission's marker rows. The words come from the labels file.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LEAD_ROLES, MISSION_ROLE_LABELS, leadLabelOf, type MissionRoleRow } from "@firstline/shared/my-cases";
import { CLINICIAN } from "@firstline/shared/user";
import { PeopleRail, roleForDrop, type RailPerson } from "@/components/my-cases/Faces";
import { railPeople } from "@/components/my-cases/usePeopleRail";
import { LeadLabel } from "./lead-label";

const [ANESTHESIA, SURGICAL] = LEAD_ROLES;
const words = (role: (typeof LEAD_ROLES)[number]) => MISSION_ROLE_LABELS[role].label;
const marker = (userId: string, role: MissionRoleRow["role"]): MissionRoleRow => ({ id: `${userId}:${role}`, missionId: "m", userId, userName: userId, role, createdAt: "2026-12-28T10:00:00.000Z" });
const clinician = (id: string, firstName: string, lastName: string) => ({ id, firstName, lastName, email: `${id}@example.test`, accountType: CLINICIAN, missions: ["m"] });

describe("a lead's label after a name", () => {
  test("nothing for a person who leads nothing", () => {
    expect(renderToStaticMarkup(React.createElement(LeadLabel, { label: null }))).toBe("");
    expect(renderToStaticMarkup(React.createElement(LeadLabel, {}))).toBe("");
    expect(renderToStaticMarkup(React.createElement(LeadLabel, { label: "" }))).toBe("");
  });

  test("small greyscale text that never breaks inside: no colour carries the meaning", () => {
    const html = renderToStaticMarkup(React.createElement(LeadLabel, { label: words(SURGICAL) }));
    expect(html).toContain(`>${words(SURGICAL)}</span>`);
    expect(html).toContain("data-lead-label");
    const classes = /class="([^"]*)"/.exec(html)![1].split(/\s+/);
    expect(classes).toContain("text-caption");
    expect(classes).toContain("whitespace-nowrap");
    expect(classes).toContain("shrink-0");
    // Foreground text and the neutral border only: no fill, no status or brand colour.
    const coloured = classes.filter((c) => /^(bg|text|border)-/.test(c) && !["text-caption", "text-foreground", "border"].includes(c) && c !== "border-[hsl(var(--border-strong))]");
    expect(coloured).toEqual([]);
  });

  test("the people rail: the label goes to the marked person only, and never to local staff", () => {
    const people = [clinician("omar", "Omar", "Khalil"), clinician("lina", "Lina", "Mansour"), clinician("james", "James", "Whitfield")];
    const markers = [marker("omar", SURGICAL), marker("lina", ANESTHESIA), marker("james", "planner"), marker("staff-1", SURGICAL)];
    const rail = railPeople([], people, [{ id: "staff-1", missionId: "m", name: "Salma Qasem", role: "Nurse anesthetist", active: true }], markers);
    const lead = (name: string) => rail.find((p) => p.name === name)?.lead ?? null;
    expect(lead("Omar Khalil")).toBe(words(SURGICAL));
    expect(lead("Lina Mansour")).toBe(words(ANESTHESIA));
    expect(lead("James Whitfield")).toBeNull();
    expect(lead("Salma Qasem")).toBeNull();
    // Without the mission's markers the rail is what it was.
    expect(railPeople([], people, []).every((p) => !p.lead)).toBe(true);
  });

  test("someone who holds both lead markers shows both, anesthesia first", () => {
    const markers = [marker("sara", SURGICAL), marker("sara", ANESTHESIA)];
    expect(leadLabelOf(markers, "sara")).toBe(`${words(ANESTHESIA)} · ${words(SURGICAL)}`);
  });

  test("the rail draws the label after the name, and the label changes nothing about a drop", () => {
    const person: RailPerson = { key: "omar", userId: "omar", name: "Omar Khalil", image: null, role: "Surgeon", count: 2, lead: words(SURGICAL) };
    const plain: RailPerson = { key: "james", userId: "james", name: "James Whitfield", image: null, role: "Surgeon", count: 0 };
    const html = renderToStaticMarkup(React.createElement(PeopleRail, { people: [person, plain], canDrag: false, rangeWord: "today" }));
    const name = html.indexOf("Omar Khalil</span>");
    const label = html.indexOf(`>${words(SURGICAL)}</span>`);
    expect(name).toBeGreaterThan(-1);
    expect(label).toBeGreaterThan(name);
    expect(html.split("data-lead-label").length - 1).toBe(1);
    // The role a dropped person takes comes from `role`, as before: a surgical lead dropped on
    // a case without a surgeon is its surgeon like anyone else, on one with a surgeon an assistant.
    expect(roleForDrop(person, { assignments: [] })).toBe(roleForDrop(plain, { assignments: [] }));
    expect(roleForDrop({ ...person, lead: words(ANESTHESIA) }, { assignments: [] })).toBe("surgeon");
  });
});
