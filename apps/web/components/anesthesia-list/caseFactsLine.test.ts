// apps/web/components/anesthesia-list/caseFactsLine.test.ts
// The line under a running case, as drawn: plain text in the facts' own words, one style
// whatever the values, and a row without facts left exactly as it was. Made-up people.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { CaseListFacts, ListFacts, ListFactsResponse } from "@firstline/shared/anesthesia";
import { ANESTHESIA_BETA_NOTE } from "@firstline/shared/beta-features";
import type { CaseListItem } from "@firstline/shared/my-cases";
import { CaseRow } from "@/components/my-cases/CaseRow";
import { CaseFactsLine, CaseFactsList, CaseFactsNote, caseFactsLine } from "./CaseFactsLine";
import { caseFactsOf, listClock, listFactsUrl } from "./useCaseFacts";

const iso = (clock: string) => `2026-03-03T${clock}:00.000Z`;
const utcClock = (moment: string) => moment.slice(11, 16);
const CASE = "case-running";

const facts = (over: Partial<ListFacts> = {}): ListFacts => ({
  startedAt: iso("14:00"),
  sinceStartMs: 42 * 60_000,
  sinceStart: "42 min",
  chartingBy: "Dr Made-up Charter",
  missingCount: 2,
  asa: "IV",
  lastRound: { at: iso("14:36"), time: "14:36", text: "121/77 · pulse 81 · SpO2 97", ageMs: 6 * 60_000, age: "6 min ago" },
  ...over,
});
const entry = (over: Partial<ListFacts> = {}, more: Partial<CaseListFacts> = {}): CaseListFacts => ({
  caseId: CASE,
  caseStartedAt: iso("13:50"),
  lastRoundShown: true,
  facts: facts(over),
  ...more,
});
const answer = (cases: CaseListFacts[]): ListFactsResponse => ({ readAt: iso("14:42"), cases });
const line = (e: CaseListFacts) => renderToStaticMarkup(React.createElement(CaseFactsLine, { entry: e, readAtMs: Date.parse(iso("14:42")), clock: utcClock }));
const text = (html: string) => html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
/** Tags with their classes and attributes, without the words between them. */
const shape = (html: string) => html.replace(/>[^<]+</g, "><");

const listItem = (over: Partial<CaseListItem> = {}): CaseListItem =>
  ({
    id: CASE,
    patientId: "patient-1",
    missionId: "mission-1",
    operation: "Made-up operation",
    hospital: null,
    status: "running",
    plannedOn: "2026-03-03",
    room: "OR 1",
    listPosition: 1,
    plannedMinutes: 60,
    standby: false,
    confirmedAt: iso("08:00"),
    confirmedByName: "Made-up Planner",
    cancelledAt: null,
    cancelledByName: null,
    cancelReason: null,
    createdAt: iso("08:00"),
    updatedAt: iso("13:50"),
    patient: { id: "patient-1", initials: "M.P.", mrn: "1042" },
    assignments: [],
    openCalls: [],
    gaps: [],
    toConfirm: false,
    startedAt: iso("13:50"),
    endedAt: null,
    ...over,
  }) as unknown as CaseListItem;
const row = (props: Partial<React.ComponentProps<typeof CaseRow>> = {}) =>
  renderToStaticMarkup(React.createElement(CaseRow, { c: listItem(), viewerId: null, ...props }));

describe("the line under a running case", () => {
  test("says the facts in their words, the round with its time and its age", () => {
    expect(text(line(entry()))).toBe("42 min since anesthesia start · Dr Made-up Charter charting · 2 missing · ASA IV · 14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago");
    // The round is one piece: its time, its values and its age wrap together.
    const round = line(entry()).split("<span data-fact=")[5];
    expect(round.startsWith('"round"')).toBe(true);
    expect(text(`<span data-fact=${round}`)).toBe("· 14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago");
  });

  test("is drawn the same whatever the values are: no class, attribute or element follows a value", () => {
    const plain = line(entry());
    const far = line(
      entry({
        missingCount: 40,
        asa: "V E",
        lastRound: { at: iso("09:00"), time: "09:00", text: "40/20 · pulse 250 · SpO2 60", ageMs: 342 * 60_000, age: "5 h 42 min ago" },
      }),
    );
    expect(text(far)).toContain("40/20 · pulse 250 · SpO2 60 · 5 h 42 min ago");
    expect(shape(far)).toBe(shape(plain));
    // One style for the whole line, the list's own quiet text; no colour word, no icon, no badge.
    expect(plain).toContain("text-caption text-muted-foreground");
    for (const word of ["red", "amber", "green", "destructive", "warning", "font-bold", "font-semibold", "<svg", "badge", "animate", "role=\"alert\""]) {
      expect(`${word}: ${plain.includes(word) || far.includes(word)}`).toBe(`${word}: false`);
    }
    const source = readFileSync(join(import.meta.dir, "CaseFactsLine.tsx"), "utf8");
    expect(source).not.toMatch(/lucide-react|sort\(|\bcn\(/);
  });

  test("a lead's label and the airway tick are words on the line like the rest: the same style, no mark", () => {
    const plain = line(entry());
    const more = line(entry({}, { chartingLead: "Made-up lead label", airway: "Airway expected to be difficult" }));
    expect(text(more)).toBe(
      "42 min since anesthesia start · Dr Made-up Charter (Made-up lead label) charting · 2 missing · ASA IV · Airway expected to be difficult · 14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago",
    );
    // One more piece (the tick), drawn exactly as the pieces beside it; the label adds no element.
    const pieces = (html: string) => shape(html).split("<span data-fact=").slice(1).map((piece) => piece.replace(/^"[a-z]+"/, ""));
    expect(pieces(more).length).toBe(pieces(plain).length + 1);
    expect(new Set(pieces(more).slice(1, -1)).size).toBe(1);
    for (const word of ["red", "amber", "destructive", "warning", "font-bold", "font-semibold", "<svg", "badge", "role=\"alert\""]) {
      expect(`${word}: ${more.includes(word)}`).toBe(`${word}: false`);
    }
  });

  test("a row without facts is unchanged in its markup; with them it gains the line and nothing else", () => {
    const before = row();
    expect(before).not.toContain("data-anesthesia-facts");
    expect(row({ facts: undefined })).toBe(before);
    expect(row({ facts: caseFactsLine(caseFactsOf(answer([])), CASE) })).toBe(before);
    expect(row({ facts: caseFactsLine(caseFactsOf(answer([entry({}, { caseId: "another-case" })])), CASE) })).toBe(before);

    const lineHtml = renderToStaticMarkup(React.createElement(CaseFactsLine, { entry: entry(), readAtMs: Date.parse(iso("14:42")) }));
    const withLine = row({ facts: caseFactsLine(caseFactsOf(answer([entry()])), CASE) });
    expect(withLine).toContain(lineHtml);
    expect(withLine.replace(lineHtml, "")).toBe(before);
    // The same in the week view's small row.
    const small = row({ compact: true });
    expect(row({ compact: true, facts: caseFactsLine(caseFactsOf(answer([entry()])), CASE) }).replace(lineHtml, "")).toBe(small);
  });

  test("the Beta sentence shows while a shown row has the line, in Kyle's words", () => {
    const note = (cases: CaseListFacts[], shown: Array<{ id: string }>) =>
      renderToStaticMarkup(React.createElement(CaseFactsNote, { facts: caseFactsOf(answer(cases)), shown }));
    expect(text(note([entry()], [{ id: CASE }]))).toBe(ANESTHESIA_BETA_NOTE);
    expect(ANESTHESIA_BETA_NOTE).toBe("Built from research. Not yet reviewed by an anesthesiologist.");
    expect(note([], [{ id: CASE }])).toBe("");
    // Facts for a case a filter has hidden: no row shows the line, so no sentence.
    expect(note([entry()], [{ id: "another-case" }])).toBe("");
  });

  test("where cases are drawn as blocks, the lines are a short list in the list's own order, each naming its case", () => {
    const cases = [listItem({ id: "second-in-the-list", room: "OR 2" }), listItem(), listItem({ id: "no-facts" })];
    const read = caseFactsOf(answer([entry(), entry({ missingCount: 40 }, { caseId: "second-in-the-list" })]));
    const html = renderToStaticMarkup(React.createElement(CaseFactsList, { facts: read, shown: cases }));
    // The order is the list's, whatever the facts say; a case without facts is not listed.
    expect([...html.matchAll(/data-case-facts-of="([^"]+)"/g)].map((m) => m[1])).toEqual(["second-in-the-list", CASE]);
    expect(text(html)).toContain("OR 2 · M.P. · #1042 · Made-up operation");
    expect(text(html)).toContain("121/77 · pulse 81 · SpO2 97 · 6 min ago");
    expect(html.split("data-anesthesia-facts=").length - 1).toBe(2);
    expect(renderToStaticMarkup(React.createElement(CaseFactsList, { facts: caseFactsOf(answer([])), shown: cases }))).toBe("");
  });

  test("the answer is read by case, and an answer that is not the route's shape gives nothing", () => {
    const read = caseFactsOf(answer([entry()]));
    expect([...read.byCase.keys()]).toEqual([CASE]);
    expect(read.readAtMs).toBe(Date.parse(iso("14:42")));
    for (const bad of [null, undefined, {} as ListFactsResponse, { readAt: "not a time", cases: [] }, { readAt: iso("14:42"), cases: null } as unknown as ListFactsResponse]) {
      expect(caseFactsOf(bad).byCase.size).toBe(0);
    }
  });

  test("a time of day is written as the page writes its own: the viewer's clock, in the zone their time display names", () => {
    const at = "2026-03-03T11:36:00.000Z";
    const prefs = (timeFormat: "12h" | "24h", timeZoneMode: "mission" | "device" | "home", homeTimeZone: string | null = null) => ({ timeFormat, timeZoneMode, homeTimeZone });
    expect(listClock(prefs("24h", "mission"), "Asia/Amman")(at)).toBe("14:36");
    expect(listClock(prefs("12h", "mission"), "Asia/Amman")(at)).toMatch(/^2:36\sPM$/);
    expect(listClock(prefs("24h", "home", "America/New_York"), "Asia/Amman")(at)).toBe("06:36");
    expect(listClock(prefs("24h", "mission"), "Asia/Amman")("not a time")).toBe("--:--");
    // The row's line takes that clock for the round's time; the age beside it does not depend on it.
    const withClock = { ...caseFactsOf(answer([entry({ lastRound: { at, time: "11:36", text: "121/77 · pulse 81 · SpO2 97", ageMs: 6 * 60_000, age: "6 min ago" } })])), clock: listClock(prefs("24h", "mission"), "Asia/Amman") };
    expect(text(renderToStaticMarkup(React.createElement(React.Fragment, null, caseFactsLine(withClock, CASE))))).toContain("14:36 · 121/77 · pulse 81 · SpO2 97 · 6 min ago");
    // The zone is the page's business, not the route's: it is not sent.
    expect(listFactsUrl({ missionId: "mission-1", from: "2026-03-03", to: "2026-03-03", missionZone: "Asia/Amman" })).not.toContain("Amman");
  });

  test("the page asks with its list's own query, and no faster than the list", () => {
    expect(listFactsUrl({ missionId: "mission-1", from: "2026-03-03", to: "2026-03-09" })).toBe("/api/anesthesia/list-facts?from=2026-03-03&to=2026-03-09&missionId=mission-1");
    expect(listFactsUrl({ missionId: null, from: "2026-03-03", to: "2026-03-03" })).toBe("/api/anesthesia/list-facts?from=2026-03-03&to=2026-03-03&missionId=org");
    expect(listFactsUrl({ missionId: null, from: "2026-03-03", to: "2026-03-03", mine: true })).toBe("/api/anesthesia/list-facts?from=2026-03-03&to=2026-03-03&mine=1");
    // The list's own pace, copied: a change there fails here.
    const pace = (file: string, name: string) => /\{[^}]*\}/.exec(readFileSync(join(import.meta.dir, file), "utf8").split(`const ${name} =`)[1])![0];
    expect(pace("useCaseFacts.ts", "LIST_PACE")).toBe(pace("../my-cases/useCaseData.ts", "LIST_OPTIONS"));
  });
});
