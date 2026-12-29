// apps/web/components/patient-chart/anesthesia/RequestCard.test.ts
//
// The chart's card for asking for anesthesia, drawn without a browser, state by state: nobody
// asked yet, the form, an open request (told, nobody to tell, later, local staff), passed up
// after ten minutes, taken, given to someone, closed by a case, withdrawn, a refusal, a failed
// load. The card offers Ask only when the server said this person may ask, and a move only when
// the server listed it.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  ASK_BUTTON,
  ASK_LATER_DOES,
  ASK_NOW_DOES,
  ASK_PICK_A_REASON,
  ASK_PICK_WHEN,
  LATER_TELLS_NOBODY,
  LOCAL_STAFF_NO_NOTICE,
  NOBODY_COULD_BE_TOLD,
  NOBODY_TOOK_IT_YET,
  NO_REQUEST_YET,
  REQUEST_CARD_TITLE,
  REQUEST_IS_NOT_AN_ORDER,
  SEND_REQUEST_BUTTON,
  emptyAskDraft,
  type AnesthesiaRequestEventRow,
  type AnesthesiaRequestRow,
  type AnesthesiaRequestsResponse,
  type AskDraft,
  type RequestAbout,
} from "@firstline/shared/anesthesia";
import { MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { EARLIER_REQUESTS, HISTORY_SHOW, LOAD_REQUESTS_FAILED, RequestCardView, type AskFormState, type RequestCardViewProps } from "./RequestCard";

const NOW = new Date("2027-01-02T10:30:00.000Z");
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();
const PATIENT = "5b0f4a52-0b3f-4c0e-9c55-0f7d2f6f2a11";
const noop = () => undefined;

const row = (over: Partial<AnesthesiaRequestRow> = {}): AnesthesiaRequestRow => ({
  id: "r1",
  patientId: PATIENT,
  missionId: "m1",
  scopeKey: "m1",
  reason: "nerve_block",
  reasonOther: null,
  urgency: "now",
  wantedOn: null,
  askedById: "asker",
  askedByName: "Made-up Surgeon",
  askedAt: minutesAgo(4),
  heldById: null,
  heldByName: null,
  heldSince: null,
  toldAgainAt: null,
  closedAt: null,
  closedById: null,
  closedByName: null,
  closeReason: null,
  caseId: null,
  recipientCount: 2,
  createdAt: minutesAgo(4),
  updatedAt: minutesAgo(4),
  ...over,
});

const about = (over: Partial<RequestAbout> = {}): RequestAbout => ({
  moves: [],
  patientInitials: "Z.M.",
  recordNumber: "10023",
  askedByLeads: [],
  heldByLeads: [],
  canOpenChart: true,
  casePlannedOn: null,
  localStaff: false,
  ...over,
});

const answer = (requests: AnesthesiaRequestRow[], abouts: Record<string, RequestAbout>, over: Partial<AnesthesiaRequestsResponse> = {}): AnesthesiaRequestsResponse => ({
  requests,
  about: abouts,
  mayAsk: !requests.some((r) => r.closedAt === null),
  localStaff: false,
  ...over,
});

const closedForm: AskFormState = { open: false, draft: emptyAskDraft(), missing: [], sending: false, problem: null };
const openForm = (draft: Partial<AskDraft> = {}, over: Partial<AskFormState> = {}): AskFormState => ({ ...closedForm, open: true, draft: { ...emptyAskDraft(), ...draft }, ...over });

function render(over: Partial<RequestCardViewProps>): string {
  const props: RequestCardViewProps = {
    load: { phase: "ready", data: answer([], {}) },
    now: NOW,
    form: closedForm,
    formatTime: (iso) => iso.slice(0, 16).replace("T", " "),
    onOpenForm: noop,
    onCancelForm: noop,
    onDraft: noop,
    onSend: noop,
    onMove: noop,
    onToggleHistory: noop,
    ...over,
  };
  return renderToStaticMarkup(React.createElement(RequestCardView, props));
}
const ready = (requests: AnesthesiaRequestRow[], abouts: Record<string, RequestAbout>, over: Partial<AnesthesiaRequestsResponse> = {}) =>
  ({ phase: "ready", data: answer(requests, abouts, over) }) as const;
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ");
const buttons = (html: string) => [...html.matchAll(/data-request-move="([a-z_]+)"/g)].map((m) => m[1]);
const hasAsk = (html: string) => /data-request-ask="true"/.test(html);

describe("nobody has asked yet", () => {
  test("says so, and offers Ask when the server said this person may ask", () => {
    const html = render({});
    expect(html).toContain('data-request-card="none"');
    expect(text(html)).toContain(REQUEST_CARD_TITLE);
    expect(text(html)).toContain(NO_REQUEST_YET);
    expect(hasAsk(html)).toBe(true);
    expect(text(html)).toContain(ASK_BUTTON);
  });

  test("offers nothing when the server did not say so", () => {
    expect(hasAsk(render({ load: ready([], {}, { mayAsk: false }) }))).toBe(false);
    const unsaid = answer([], {});
    delete unsaid.mayAsk;
    expect(hasAsk(render({ load: { phase: "ready", data: unsaid } }))).toBe(false);
    // And the form is not drawn for someone who may not ask, even if the page thinks it is open.
    expect(render({ load: ready([], {}, { mayAsk: false }), form: openForm() })).not.toContain("data-request-form");
  });

  test("loading, and a load that failed, offer nothing", () => {
    const loading = render({ load: { phase: "loading" } });
    expect(text(loading)).toContain("Loading");
    expect(hasAsk(loading)).toBe(false);
    const failed = render({ load: { phase: "failed", message: LOAD_REQUESTS_FAILED } });
    expect(text(failed)).toContain(LOAD_REQUESTS_FAILED);
    expect(hasAsk(failed)).toBe(false);
  });
});

describe("the form", () => {
  test("asks for a reason from the draft list and for now or later, picks nothing itself, and says a request is not an order", () => {
    const html = render({ form: openForm() });
    expect(html).toContain("data-request-form");
    expect(text(html)).toContain(REQUEST_IS_NOT_AN_ORDER);
    expect(text(html)).toContain("Draft, not yet checked by a clinician");
    expect(html).toContain('id="request-reason"');
    expect(html).toContain('id="request-now"');
    expect(html).toContain('id="request-later"');
    // Neither now nor later is picked for the person.
    expect((html.match(/aria-checked="true"/g) ?? []).length).toBe(0);
    expect(text(html)).toContain(SEND_REQUEST_BUTTON);
    // Every control has a name.
    for (const id of ["request-reason", "request-now", "request-later"]) expect(html).toContain(`for="${id}"`);
    expect(html).toContain('aria-labelledby="request-when-label"');
  });

  test("says what now does and what later does, once one is picked", () => {
    const now = render({ form: openForm({ reason: "line", urgency: "now" }) });
    expect(text(now)).toContain(ASK_NOW_DOES);
    expect(now).not.toContain('id="request-day"');
    const later = render({ form: openForm({ reason: "line", urgency: "later" }) });
    expect(text(later)).toContain(ASK_LATER_DOES);
    expect(later).toContain('id="request-day"');
    expect(later).toContain('for="request-day"');
  });

  test("on a mission with local staff, now is said to send no notice", () => {
    const html = render({ load: ready([], {}, { localStaff: true }), form: openForm({ reason: "line", urgency: "now" }) });
    expect(text(html)).toContain(LOCAL_STAFF_NO_NOTICE);
    expect(text(html)).not.toContain(ASK_NOW_DOES);
  });

  test("Other asks for a few words, at most 80 characters", () => {
    const html = render({ form: openForm({ reason: "other" }) });
    expect(html).toContain('id="request-other"');
    expect(html).toContain('maxLength="80"');
    expect(html).toContain('for="request-other"');
    expect(render({ form: openForm({ reason: "line" }) })).not.toContain('id="request-other"');
  });

  test("says what is missing, and shows the server's words when it refused", () => {
    const missing = render({ form: openForm({}, { missing: [ASK_PICK_A_REASON, ASK_PICK_WHEN] }) });
    expect(text(missing)).toContain(`${ASK_PICK_A_REASON} ${ASK_PICK_WHEN}`);
    const refused = render({ form: openForm({ reason: "line", urgency: "now" }, { problem: "This patient already has an open request for anesthesia." }) });
    expect(text(refused)).toContain("This patient already has an open request for anesthesia.");
  });

  test("proposes nothing: no drug, no dose, no plan in any state of the form", () => {
    for (const draft of [{}, { reason: "nerve_block", urgency: "now" }, { reason: "other", urgency: "later" }] as Partial<AskDraft>[]) {
      const said = text(render({ form: openForm(draft) }));
      expect(said).not.toMatch(/\b(mg|ml|mcg)\b/i);
      expect(said).not.toMatch(/\b(recommend|suggest|should)\b/i);
    }
  });
});

describe("an open request", () => {
  test("the person who asked reads how many people were told, that nobody took it yet, and can withdraw", () => {
    const html = render({ load: ready([row()], { r1: about({ moves: ["withdraw"] }) }) });
    expect(html).toContain('data-request-card="open"');
    expect(text(html)).toContain("Nerve block Now");
    expect(text(html)).toContain("Asked by Made-up Surgeon · 4 min ago");
    expect(text(html)).toContain("2 people were told.");
    expect(text(html)).toContain(NOBODY_TOOK_IT_YET);
    expect(buttons(html)).toEqual(["withdraw"]);
    // One open request per patient: no second Ask while this one is open.
    expect(hasAsk(html)).toBe(false);
  });

  test("the words about who was told say a number and nothing about who they were", () => {
    const html = render({ load: ready([row({ recipientCount: 1 })], { r1: about() }) });
    const told = /data-request-told[^>]*>([^<]*)</.exec(html)?.[1] ?? "";
    expect(told).toBe("1 person was told.");
  });

  test("nobody could be told: said plainly, with what to do instead", () => {
    const html = render({ load: ready([row({ recipientCount: 0 })], { r1: about({ moves: ["withdraw"] }) }) });
    expect(text(html)).toContain(NOBODY_COULD_BE_TOLD);
  });

  test("later, and a mission with local staff: no notice was sent, and the card says why", () => {
    const later = render({ load: ready([row({ urgency: "later", wantedOn: "2027-01-04", recipientCount: 0 })], { r1: about() }) });
    expect(text(later)).toContain("Later, Mon 4 Jan");
    expect(text(later)).toContain(LATER_TELLS_NOBODY);
    const local = render({ load: ready([row({ recipientCount: 0 })], { r1: about({ localStaff: true }) }) });
    expect(text(local)).toContain(LOCAL_STAFF_NO_NOTICE);
  });

  test("not taken after ten minutes: the plain words with the age, and that it was passed up once", () => {
    const html = render({ load: ready([row({ askedAt: minutesAgo(14), toldAgainAt: minutesAgo(4) })], { r1: about({ moves: ["withdraw"] }) }) });
    expect(text(html)).toContain("Not taken, 14 min");
    expect(text(html)).toContain("Still not taken after 10 minutes");
    expect(text(html)).toContain("Nothing more is sent.");
    expect(html).not.toMatch(/animate-pulse|blink|<audio/);
  });

  test("someone on the care team who has no part in it reads the request and is offered nothing", () => {
    const html = render({ load: ready([row()], { r1: about() }) });
    expect(buttons(html)).toEqual([]);
    expect(hasAsk(html)).toBe(false);
  });

  test("a row that names the reader gives no button unless the server listed the move", () => {
    const mine = row({ askedById: "me", heldById: "me", heldByName: "Made-up Me", heldSince: minutesAgo(1) });
    expect(buttons(render({ load: ready([mine], { r1: about() }) }))).toEqual([]);
    expect(buttons(render({ load: ready([mine], {}) }))).toEqual([]);
  });
});

describe("taken, given, closed", () => {
  const taken = row({ heldById: "h", heldByName: "Made-up Holder", heldSince: minutesAgo(2) });

  test("taken: who took it and when; the holder can give it back or close it", () => {
    const html = render({ load: ready([taken], { r1: about({ moves: ["give_back", "close"] }) }) });
    expect(html).toContain('data-request-card="taken"');
    expect(text(html)).toContain("Taken by Made-up Holder · 2 min ago");
    expect(text(html)).not.toContain(NOBODY_TOOK_IT_YET);
    expect(buttons(html)).toEqual(["give_back", "close"]);
  });

  test("given to the mission's lead: the name carries the label from the labels file", () => {
    const html = render({ load: ready([taken], { r1: about({ moves: ["withdraw"], heldByLeads: ["anesthesia_lead"] }) }) });
    expect(text(html)).toContain(MISSION_ROLE_LABELS.anesthesia_lead.label);
    expect((html.match(/data-lead-label/g) ?? []).length).toBe(1);
  });

  test("the history lists every move with its time, when it is opened", () => {
    const events: AnesthesiaRequestEventRow[] = [
      { id: "e1", requestId: "r1", what: "asked", byId: "asker", byName: "Made-up Surgeon", toId: null, toName: null, at: "2027-01-02T10:26:00.000Z" },
      { id: "e2", requestId: "r1", what: "told", byId: null, byName: null, toId: null, toName: null, at: "2027-01-02T10:26:01.000Z" },
      { id: "e3", requestId: "r1", what: "given_to", byId: "l", byName: "Made-up Lead", toId: "h", toName: "Made-up Holder", at: "2027-01-02T10:28:00.000Z" },
    ];
    const shut = render({ load: ready([taken], { r1: about() }) });
    expect(text(shut)).toContain(HISTORY_SHOW);
    expect(shut).toContain('aria-expanded="false"');
    expect(shut).not.toContain("data-request-history=");
    const open = render({ load: ready([taken], { r1: about() }), history: { open: true, events } });
    expect(open).toContain('aria-expanded="true"');
    expect(text(open)).toContain("2027-01-02 10:26: Asked by Made-up Surgeon");
    expect(text(open)).toContain("2027-01-02 10:26: A notice was sent");
    expect(text(open)).toContain("2027-01-02 10:28: Given to Made-up Holder by Made-up Lead");
  });

  test("closed by a case, and withdrawn: under Earlier requests, with how each ended; Ask is offered again", () => {
    const byCase = row({ id: "c1", closedAt: minutesAgo(30), closeReason: "case_made", closedByName: "Made-up Holder", askedAt: "2027-01-01T08:00:00.000Z" });
    const withdrawn = row({ id: "c2", urgency: "later", closedAt: minutesAgo(90), closeReason: "withdrawn", closedByName: "Made-up Surgeon", askedAt: "2026-12-30T08:00:00.000Z" });
    const html = render({ load: ready([byCase, withdrawn], { c1: about(), c2: about() }) });
    expect(html).toContain('data-request-card="none"');
    expect(text(html)).toContain(EARLIER_REQUESTS);
    expect(text(html)).toContain("Nerve block · Now · asked by Made-up Surgeon, 2027-01-01 08:00. Closed: a case was made for the patient.");
    expect(text(html)).toContain("Nerve block · Later · asked by Made-up Surgeon, 2026-12-30 08:00. Withdrawn by Made-up Surgeon.");
    expect(text(html)).toContain("No request is open.");
    expect(buttons(html)).toEqual([]);
    expect(hasAsk(html)).toBe(true);
  });

  test("a refusal is shown in the server's words", () => {
    const html = render({
      load: ready([taken], { r1: about() }),
      problem: { id: "r1", message: "Made-up Holder already took this request." },
    });
    expect(html).toContain("data-request-problem");
    expect(text(html)).toContain("Made-up Holder already took this request.");
  });

  test("what was typed under Other is drawn as text, at most 80 characters", () => {
    const typed = `<script>alert(1)</script> ${"y".repeat(100)}`;
    const open = render({ load: ready([row({ reason: "other", reasonOther: typed })], { r1: about() }) });
    expect(open).not.toContain("<script>");
    expect(open).toContain("&lt;script&gt;");
    expect(open).not.toContain("y".repeat(60));
    const closed = render({ load: ready([row({ reason: "other", reasonOther: typed, closedAt: minutesAgo(1), closeReason: "withdrawn" })], { r1: about() }) });
    expect(closed).not.toContain("<script>");
    expect(closed).not.toContain("y".repeat(60));
  });
});
