// components/patient-chart/anesthesia/round2Views.test.ts
// What round 2 adds to the web chart's case view and to the printed sheet, read from their
// rendered text: drips with the totals a person entered, where the patient went and who took
// over, paper pages, and the short case's layout. And that a case with none of these is drawn
// exactly as before. Made-up people, a made-up case and arbitrary numbers only.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  DRIP_NOT_STOPPED,
  DRIP_NO_TOTAL,
  DRIP_TOTAL_KEY_LINE,
  PAPER_PAGE_SOURCE,
  SHORT_CASE_MISSING_NOTE,
  caseView,
  type CaseRecordResponse,
} from "@firstline/shared/anesthesia";
import { at, iso } from "@firstline/shared/anesthesia/testing";
import { ANESTHESIA_BETA_NOTE, ANESTHESIA_BETA_PRINT_NOTE } from "@firstline/shared/beta-features";
import { LEAD_ROLES, MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { pageStretches } from "@/lib/anesthesia/pageLayout";
import { NO_PAPER_PAGE, PAPER_PAGES_DEMO_LINE, PAPER_PAGES_TITLE } from "@/lib/anesthesia/paperPagesView";
import { AnesthesiaPageGrid } from "./AnesthesiaPageGrid";
import { AnesthesiaPrintSheet, dripPrintLine } from "./AnesthesiaPrintSheet";
import { CaseRecordView } from "./CaseRecordView";
import { InfusionLines } from "./InfusionLines";
import { PaperPageList } from "./PaperPageList";
import { MADE_UP_RECEIVER_ID, madeUpAssessment, madeUpCase, madeUpRound2Case, madeUpShortCase } from "./testing/madeUpCase";

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");

const WEIGHT = "62 kg, weighed 1 Mar 2026";
const ALLERGY = "Allergy: made-up-cillin";
const viewOf = (response: CaseRecordResponse, leads: { userId: string | null; role: string }[] | null = null) =>
  caseView({ response, templates: [], drugs: [], patientAssessments: [madeUpAssessment()], weightKg: 62, nowMs: at("20:00"), leads });
const screen = (response: CaseRecordResponse, more: Record<string, unknown> = {}) =>
  renderToStaticMarkup(React.createElement(CaseRecordView, { view: viewOf(response), weightLine: WEIGHT, allergyLine: ALLERGY, ...more }));
const sheet = (response: CaseRecordResponse, more: Record<string, unknown> = {}) =>
  renderToStaticMarkup(
    React.createElement(AnesthesiaPrintSheet, {
      view: viewOf(response),
      patient: { name: "Made-up Patient", recordNumber: "1042", born: "1 Jan 1980" },
      weightLine: WEIGHT,
      allergyLine: ALLERGY,
      organization: "Sample Organization",
      printedAt: "3 Mar 2026 16:02",
      ...more,
    }),
  );

/** Words and classes that would judge a value. None may come with a drip, a handoff or a page. */
const JUDGING = ["text-red", "bg-red", "text-amber", "bg-amber", "text-destructive", "bg-destructive", "text-yellow", "warning", "Warning", "too high", "too low", "exceeds", "recommended", "suggest", 'role="alert"'];

describe("a case with none of round 2 is drawn exactly as before", () => {
  test("the screen: empty lists from the route, and no paper pages handed in, change no character", () => {
    const before = screen(madeUpCase());
    const withEmpty = screen({ ...madeUpCase({ kind: "operation", shortKind: null }), infusionSteps: [], handoffs: [] } as CaseRecordResponse);
    expect(withEmpty).toBe(before);
    for (const part of ["data-case-drips", "data-case-after", "data-case-paper", "data-short-case", "data-case-drip-totals"]) {
      expect(`${part}: ${before.includes(part)}`).toBe(`${part}: false`);
    }
  });

  test("the printed sheet: the same, with no paper page and with a count of none", () => {
    const before = sheet(madeUpCase());
    expect(sheet({ ...madeUpCase(), infusionSteps: [], handoffs: [] } as CaseRecordResponse, { paperPageCount: 0 })).toBe(before);
    for (const part of ["data-print-drips", "data-print-after", "data-print-paper-pages", "data-print-short-case", "data-print-drip-total"]) {
      expect(`${part}: ${before.includes(part)}`).toBe(`${part}: false`);
    }
  });
});

describe("drips on the case view", () => {
  const html = screen(madeUpRound2Case());
  const shown = text(html);

  test("each rate as typed with its time and how long it ran", () => {
    expect(shown).toContain("Madeupofol strength 10 mg/mL · IV");
    // Each row says how long the rate ran and who charted it twice in the markup: in columns for a
    // wide screen, and under the rate for a narrow one (one of the two is hidden by the screen's width).
    expect(shown).toContain("14:10 Started at 7 ml/h Ran for 25 min · Dr Test 25 min Dr Test");
    expect(shown).toContain("14:35 Changed to 11 ml/h Ran for 35 min · Dr Test 35 min Dr Test");
    // A rate per kg is written as typed, to the last digit, in its own unit.
    expect(shown).toContain("14:20 Started at 0.0125 mcg/kg/min not ended in this record");
  });

  test("on a narrow screen the last two columns sit under the rate, and no part is left to scroll sideways", () => {
    const drips = renderToStaticMarkup(React.createElement(InfusionLines, { infusions: viewOf(madeUpRound2Case()).infusions! }));
    expect(drips).not.toContain("overflow-x-auto");
    expect(drips).not.toContain("min-w-");
    expect(drips.split("data-infusion-rate-narrow").length - 1).toBe(3);
    expect(drips.split('class="hidden py-1').length - 1).toBe(6);
  });

  test("the stop, and the total a person entered with whether it was typed", () => {
    expect(shown).toContain("Stopped 15:10");
    expect(shown).toContain("Total: 13 ml (typed)");
    expect(shown).toContain(DRIP_NOT_STOPPED);
    expect(shown).toContain(DRIP_TOTAL_KEY_LINE);
  });

  test("a drip without a total says so and is never filled in", () => {
    const res = madeUpRound2Case();
    const noTotal = { ...res, infusionSteps: res.infusionSteps!.map((s) => (s.id === "a-stop" ? { ...s, total: null, totalUnit: null, totalSource: null } : s)) } as CaseRecordResponse;
    const shownNoTotal = text(screen(noTotal));
    expect(shownNoTotal).toContain(`Total: ${DRIP_NO_TOTAL}`);
    expect(shownNoTotal).toContain(`Madeupofol (drip) ${DRIP_NO_TOTAL}`);
    // 7 ml/h for 25 min and 11 ml/h for 35 min would be about 9.3 ml: nobody typed it, so it is nowhere.
    expect(shownNoTotal).not.toContain("9.3");
  });

  test("totals: the drip is a line of its own, and the doses add up as they did", () => {
    expect(shown).toContain("Madeupcaine (IV) 50 mg");
    expect(shown).toContain("Madeupofol (drip) 13 ml (typed)");
    expect(shown).toContain(`Samplamine (drip) ${DRIP_NOT_STOPPED}`);
    expect(shown).toContain("It is not added to the doses, and none is worked out here.");
  });

  test("the struck stop stays, struck through, beside the stop that replaced it", () => {
    expect(html).toMatch(/data-entry="a-stop-wrong" data-entry-struck="yes"/);
    expect(shown).toContain("Drip stopped: Madeupofol · total 31 mg (typed)");
    expect(shown).toContain("Replaced by: 15:10 Drip stopped: Madeupofol · total 13 ml (typed) (Dr Test)");
  });

  test("the drips are in the order they were started, whatever their rates, and nothing judges one", () => {
    const res = madeUpRound2Case();
    const high = { ...res, infusionSteps: res.infusionSteps!.map((s) => (s.id === "drip-b" ? { ...s, rate: 999999 } : s)) } as CaseRecordResponse;
    const order = (h: string) => [...h.matchAll(/data-infusion="([^"]+)"/g)].map((m) => m[1]);
    expect(order(screen(high))).toEqual(order(html));
    expect(order(html)).toEqual(["drip-a", "drip-b"]);
    // The markup around the changed number is the same: only the digits differ.
    expect(screen(high).replace(/999999/g, "0.0125")).toBe(html);
    const drips = renderToStaticMarkup(React.createElement(InfusionLines, { infusions: viewOf(high).infusions! }));
    for (const word of JUDGING) expect(`${word}: ${drips.includes(word)}`).toBe(`${word}: false`);
  });
});

describe("where the patient went and who took over", () => {
  test("one line under its own heading, with who charted it", () => {
    const shown = text(screen(madeUpRound2Case()));
    expect(shown).toContain("After the case Where the patient went and who took over 15:20 Went to Recovery area (bed 3). Taken over by Nurse Made-up Receiver, recovery nurse. Dr Test");
  });

  test("a receiver who holds a lead's marker carries the label; the label changes nothing else on the page", () => {
    const label = MISSION_ROLE_LABELS[LEAD_ROLES[0]].label;
    const render = (leads: { userId: string | null; role: string }[] | null) =>
      renderToStaticMarkup(React.createElement(CaseRecordView, { view: viewOf(madeUpRound2Case(), leads), weightLine: WEIGHT, allergyLine: ALLERGY }));
    const marked = render([{ userId: MADE_UP_RECEIVER_ID, role: LEAD_ROLES[0] }]);
    expect(text(marked)).toContain(`Taken over by Nurse Made-up Receiver (${label}), recovery nurse.`);
    expect(marked.split(` (${label})`).join("")).toBe(render(null));
  });
});

describe("paper pages", () => {
  const pages = [
    { id: "p-2", url: "a/2.jpg", uploadedAt: iso("16:30"), contentType: "image/jpeg", source: PAPER_PAGE_SOURCE, caseId: "case-1" },
    { id: "p-1", url: "a/1.pdf", uploadedAt: iso("15:00"), contentType: "application/pdf", source: PAPER_PAGE_SOURCE, caseId: "case-1" },
  ];

  test("the list: each page with when it was added, and that it was after the signature when so", () => {
    const html = renderToStaticMarkup(
      React.createElement(PaperPageList, { pages: [pages[1], pages[0]], urls: new Map([["a/2.jpg", "https://files.example/2"]]), signedAt: iso("15:40") }),
    );
    const shown = text(html);
    expect(shown).toContain("Page 1 Added 3 Mar 2026 15:00");
    expect(shown).toContain("Page 2 Added 3 Mar 2026 16:30, after the record was signed");
    expect(html).toContain('src="https://files.example/2"');
    // A page whose address is not in yet cannot be opened, and shows no broken picture.
    expect(html.split('disabled=""').length - 1).toBe(1);
    expect(text(renderToStaticMarkup(React.createElement(PaperPageList, { pages: [], urls: new Map(), signedAt: null })))).toContain(NO_PAPER_PAGE);
  });

  test("the case view draws the part only when the chart hands it in", () => {
    const html = screen(madeUpCase(), { paperPages: React.createElement("p", null, PAPER_PAGES_DEMO_LINE) });
    expect(text(html)).toContain(`${PAPER_PAGES_TITLE} ${PAPER_PAGES_DEMO_LINE}`);
    expect(html).toContain("data-case-paper");
  });
});

describe("the printed sheet with round 2", () => {
  const html = sheet(madeUpRound2Case(), { paperPageCount: 2 });
  const shown = text(html);

  test("drips with the totals a person entered", () => {
    expect(shown).toContain("Madeupofol (strength 10 mg/mL · IV): 14:10 7 ml/h for 25 min; 14:35 11 ml/h for 35 min · Stopped 15:10 · total: 13 ml (typed)");
    expect(shown).toContain(`Samplamine: 14:20 0.0125 mcg/kg/min · ${DRIP_NOT_STOPPED}`);
    expect(shown).toContain("Madeupofol (drip): 13 ml (typed)");
    expect(shown).toContain(DRIP_TOTAL_KEY_LINE);
    expect(dripPrintLine(viewOf(madeUpRound2Case()).infusions![1])).toBe(`14:20 0.0125 mcg/kg/min · ${DRIP_NOT_STOPPED}`);
  });

  test("the totals box is what was typed: the doses summed as before, the drip beside them", () => {
    // Redone by hand from madeUpCase: Madeupcaine 70 mg was struck, 50 mg replaced it; Samplecillin 2 g; fluid in 500 ml; blood loss 150 ml.
    expect(shown).toContain("Madeupcaine: 50 mg (IV)");
    expect(shown).toContain("Samplecillin: 2 g (IV)");
    expect(shown).toContain("Fluid in: 500 ml");
    expect(shown).not.toContain("120 mg");
  });

  test("the handoff line and the paper pages line", () => {
    expect(shown).toContain("After the case 15:20 Went to Recovery area (bed 3). Taken over by Nurse Made-up Receiver, recovery nurse.");
    expect(shown).toContain("Paper pages: 2, kept in the chart");
    expect(text(sheet(madeUpCase(), { paperPageCount: 1 }))).toContain("Paper pages: 1, kept in the chart");
  });

  test("the struck stop is on paper with what replaced it", () => {
    expect(shown).toContain("15:10 Drip stopped: Madeupofol · total 31 mg (typed)");
    expect(shown).toContain("replaced by 15:10 Drip stopped: Madeupofol · total 13 ml (typed)");
  });

  test("the footer is the one agreed line, and the sheet judges nothing", () => {
    expect(ANESTHESIA_BETA_PRINT_NOTE).toBe("Recorded with Firstline's anesthesia record (in review).");
    expect(html).toMatch(new RegExp(`data-print-beta-note[^>]*>${ANESTHESIA_BETA_PRINT_NOTE.replace(/[.()']/g, (c) => (c === "'" ? "&#x27;" : `\\${c}`))}</div></div>$`));
    for (const word of JUDGING) expect(`${word}: ${html.includes(word)}`).toBe(`${word}: false`);
  });

  test("a long case with a drip: the bar runs through every stretch it crosses, and the total is on each", () => {
    const res = madeUpRound2Case();
    const long = { ...res, infusionSteps: res.infusionSteps!.map((s) => (s.id === "a-stop" || s.id === "a-stop-wrong" ? { ...s, happenedAt: iso("18:40"), enteredAt: iso("18:40") } : s)) } as CaseRecordResponse;
    const page = viewOf(long).page;
    const stretches = pageStretches(page, 12);
    expect(stretches.length).toBeGreaterThan(2);
    const rows = stretches.map((s) => s.page.dripRows!.find((r) => r.id === "drip-a")!);
    expect(rows.every((r) => r.total === "13 ml")).toBe(true);
    expect(rows[0].continues).toEqual({ before: false, after: true });
    expect(rows[rows.length - 1].continues?.after).toBe(false);
    const longSheet = sheet(long);
    expect(longSheet.split("data-drip-bar").length - 1).toBeGreaterThan(3);
    expect(text(longSheet)).toContain("Part 1 of");
  });
});

describe("a drip on the page", () => {
  const page = viewOf(madeUpRound2Case()).page;
  const html = renderToStaticMarkup(React.createElement(AnesthesiaPageGrid, { page, columnWidth: 40 }));

  test("a row of its own: the bar from start to stop, the rate where it was set, the total at the right", () => {
    expect(text(html)).toContain("Drips");
    expect(text(html)).toContain("Madeupofol drip");
    // The first column is 13:55 (the first entry), so the start at 14:10 is 15 minutes in: 120 px at 8 px a minute.
    const row = html.match(/data-drip-row="drip-a".*?(?=data-drip-row="drip-b")/s)![0];
    expect(row).toMatch(/left:120px;width:480px[^"]*" data-drip-bar/);
    expect(text(row)).toContain("7 ml/h");
    expect(text(row)).toContain("11 ml/h");
    expect(row).toContain("data-drip-stop");
    expect(text(html)).toContain("13 ml");
  });

  test("a drip that was not stopped runs on to the edge, with no end mark and no total", () => {
    const row = html.match(/data-drip-row="drip-b".*?<\/div><\/div>/s)![0];
    expect(row).toContain("data-drip-bar");
    expect(row).not.toContain("data-drip-stop");
  });

  test("the bar is drawn in the text colour, the same whatever the rate", () => {
    const res = madeUpRound2Case();
    const high = { ...res, infusionSteps: res.infusionSteps!.map((s) => (s.id === "drip-a" ? { ...s, rate: 700 } : s)) } as CaseRecordResponse;
    const other = renderToStaticMarkup(React.createElement(AnesthesiaPageGrid, { page: viewOf(high).page, columnWidth: 40 }));
    expect(other.replace(/700 ml\/h/g, "7 ml/h")).toBe(html);
    for (const word of JUDGING) expect(`${word}: ${html.includes(word)}`).toBe(`${word}: false`);
  });

  // Two rates set less than a column apart were printed over each other (absolute, same top).
  describe("rates of one drip set close together", () => {
    const res = madeUpRound2Case();
    /** The second rate of drip-a a minute after its start, and a third two minutes later. */
    const close = {
      ...res,
      infusionSteps: [
        ...res.infusionSteps!.map((s) => (s.id === "a-rate" ? { ...s, happenedAt: iso("14:11"), enteredAt: iso("14:11") } : s)),
        { ...res.infusionSteps!.find((s) => s.id === "a-rate")!, id: "a-rate-2", rate: 0.0125, rateUnit: "mcg/kg/min", happenedAt: iso("14:13"), enteredAt: iso("14:13") },
      ],
    } as CaseRecordResponse;
    const rowOf = (markup: string) => markup.match(/data-drip-row="drip-a".*?(?=data-drip-row="drip-b")/s)![0];
    /** Each rate of the row: its words, where it starts and how far down it is written. */
    const ratesOf = (row: string) =>
      [...row.matchAll(/<span[^>]*style="([^"]*)"[^>]*data-drip-rate="(\d+)"[^>]*>([^<]*)<\/span>/g)].map((m) => ({
        text: m[3],
        line: Number(m[2]),
        left: Number(/left:([\d.]+)px/.exec(m[1])![1]),
        top: Number(/top:([\d.]+)px/.exec(m[1])![1]),
      }));
    /** How tall drip-a's row is (its own box, in the middle of the page). */
    const heightOf = (markup: string) => Number(/style="height:([\d.]+)px[^"]*" data-drip-row="drip-a"/.exec(markup)![1]);

    for (const [name, compact] of [["on screen", false], ["on the printed sheet", true]] as const) {
      test(`${name}: each rate is whole, at its own time, on a line of its own`, () => {
        const grid = (r: CaseRecordResponse) => renderToStaticMarkup(React.createElement(AnesthesiaPageGrid, { page: viewOf(r).page, columnWidth: 40, compact }));
        const rates = ratesOf(rowOf(grid(close)));
        expect(rates.map((r) => r.text)).toEqual(["7 ml/h", "11 ml/h", "0.0125 mcg/kg/min"]);
        expect(rates.map((r) => r.line)).toEqual([0, 1, 2]);
        // 8 px a minute: 14:10, 14:11 and 14:13 are 15, 16 and 18 minutes in, 3 px after the place.
        expect(rates.map((r) => r.left)).toEqual([123, 131, 147]);
        // One under the other, at least the height of the words apart (11 px on screen, 8 pt printed).
        expect(rates[1].top - rates[0].top).toBeGreaterThanOrEqual(11);
        expect(rates[2].top - rates[1].top).toBe(rates[1].top - rates[0].top);
        // The row is as much taller as the last rate is lower; the made-up case's two rates, 25 minutes apart, get two lines too.
        const before = grid(res);
        expect(ratesOf(rowOf(before)).map((r) => r.line)).toEqual([0, 1]);
        expect(heightOf(grid(close)) - heightOf(before)).toBe(rates[2].top - rates[1].top);
      });
    }

    test("the row's label and total cells are as tall as the row", () => {
      const markup = renderToStaticMarkup(React.createElement(AnesthesiaPageGrid, { page: viewOf(close).page, columnWidth: 40 }));
      const tall = heightOf(markup);
      // No other row of the made-up page is that tall: the label's cell, the row and the total's cell.
      expect(markup.split(`height:${tall}px`).length - 1).toBe(3);
    });
  });
});

describe("the short case", () => {
  const html = screen(madeUpShortCase());
  const shown = text(html);

  test("the short layout on screen: kind, where, start and end; no page, no pauses, no monitors", () => {
    expect(shown).toContain("Short case Line placement");
    expect(shown).toContain("Where Ward 2, bed 4");
    expect(shown).toContain("Started 10:05");
    expect(shown).toContain("Ended 10:25");
    expect(shown).toContain(ANESTHESIA_BETA_NOTE);
    for (const part of ["data-case-page", "data-case-pauses", "data-case-monitors", "data-anesthesia-page"]) {
      expect(`${part}: ${html.includes(part)}`).toBe(`${part}: false`);
    }
    for (const word of ["Technique", "Staffing", "Template", "Checklist pauses"]) expect(`${word}: ${shown.includes(word)}`).toBe(`${word}: false`);
    expect(shown).toContain("10:12 Note: Made-up note about the line");
    expect(shown).toContain("Went to Ward. Nobody is named as taking over.");
  });

  test("a line placed with a start, an end and a note has nothing missing; the list says it is a draft", () => {
    expect(shown).toContain("Nothing is listed as missing.");
    expect(shown).toContain(SHORT_CASE_MISSING_NOTE.toLowerCase());
    expect(shown).toContain("No dose and no fluid is charted.");
    const block = madeUpShortCase({ shortKind: "nerve_block", operation: "Nerve block" });
    expect(text(screen(block))).toContain("No dose charted");
  });

  test("it prints as a list, not as the page", () => {
    const paper = sheet(madeUpShortCase(), { width: 700 });
    const printed = text(paper);
    expect(paper).not.toContain("data-anesthesia-page");
    expect(printed).toContain("Short case Line placement Kind: Line placement");
    expect(printed).toContain("Where: Ward 2, bed 4");
    expect(printed).toContain("Entries 10:05 Anesthesia start (Dr Test) 10:12 Note: Made-up note about the line (Dr Test) 10:25 Anesthesia end (Dr Test)");
    expect(printed).toContain("After the case 10:30 Went to Ward. Nobody is named as taking over.");
    for (const word of ["Checklist pauses", "Monitors", "∨ systolic", "Technique"]) expect(`${word}: ${printed.includes(word)}`).toBe(`${word}: false`);
    expect(printed).toContain(ANESTHESIA_BETA_PRINT_NOTE);
  });
});
