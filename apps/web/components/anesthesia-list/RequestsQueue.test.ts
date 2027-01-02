// apps/web/components/anesthesia-list/RequestsQueue.test.ts
//
// "Asked for, no case yet" on the Theatre list, drawn without a browser: what a line says, for
// the person who asked, for someone who may take it and for someone who may not; a request that
// is taken; one nobody took after ten minutes; a mission with local staff; and the Beta feature
// off. The queue draws a button only where the server's answer lists the move, and a link to the
// chart only where the server said this person can open it.
//
// Who may do what is held on the server: lib/anesthesia/round2.db.test.ts, "a request's answer
// says what the caller may do".
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  LOCAL_STAFF_NO_NOTICE,
  NOBODY_ELSE_COULD_TAKE,
  REQUESTS_QUEUE_TITLE,
  REQUEST_MOVE_LABELS,
  TAKING_OPENS_THE_CHART,
  WHO_CAN_TAKE,
  type AnesthesiaRequestRow,
  type RequestAbout,
  type RequestAction,
} from "@firstline/shared/anesthesia";
import { MISSION_ROLE_LABELS } from "@firstline/shared/my-cases";
import { DEFAULT_ORG_PROFILE, OrgProvider } from "@/components/org/OrgProvider";
import { GIVE_TO_LOADING, GiveToChoices, RequestMoveButtons } from "./RequestMoves";
import { RequestsQueueView, useRequestsQueue, type RequestsQueueViewProps } from "./RequestsQueue";

const NOW = new Date("2027-01-02T10:30:00.000Z");
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();
const MISSION = "a7c43f81-496d-5c26-ae53-97faf1ac3d5d";
const PATIENT = "5b0f4a52-0b3f-4c0e-9c55-0f7d2f6f2a11";
const noop = () => undefined;

const row = (over: Partial<AnesthesiaRequestRow> = {}): AnesthesiaRequestRow => ({
  id: "r1",
  patientId: PATIENT,
  missionId: MISSION,
  scopeKey: MISSION,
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
  canOpenChart: false,
  casePlannedOn: null,
  localStaff: false,
  ...over,
});

function render(requests: AnesthesiaRequestRow[], abouts: Record<string, RequestAbout>, over: Partial<RequestsQueueViewProps> = {}): string {
  return renderToStaticMarkup(React.createElement(RequestsQueueView, { requests, about: abouts, now: NOW, onMove: noop, ...over }));
}
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const buttons = (html: string) => [...html.matchAll(/data-request-move="([a-z_]+)"/g)].map((m) => m[1]);
const lines = (html: string) => [...html.matchAll(/<li[^>]*data-request="([^"]+)"[^>]*>/g)].map((m) => m[1]);

describe("the queue, by who is looking", () => {
  test("the person who asked: the line, Withdraw, and the way back to the chart they could already open", () => {
    const html = render([row()], { r1: about({ moves: ["withdraw"], canOpenChart: true }) });
    expect(text(html)).toContain(`${REQUESTS_QUEUE_TITLE} (1)`);
    expect(text(html)).toContain("Z.M. #10023 Nerve block Now");
    expect(text(html)).toContain("Asked by Made-up Surgeon · 4 min ago");
    expect(buttons(html)).toEqual(["withdraw"]);
    expect(html).toContain(`href="/patient/${PATIENT}"`);
  });

  test("someone who may take it: I'll take it, and no way into the chart before that", () => {
    const html = render([row()], { r1: about({ moves: ["take"] }) });
    expect(buttons(html)).toEqual(["take"]);
    expect(text(html)).toContain(REQUEST_MOVE_LABELS.take);
    expect(html).not.toContain("/patient/");
    expect(html).not.toContain("data-request-chart");
  });

  test("someone who may not take it: the line and nothing to press", () => {
    const html = render([row()], { r1: about() });
    expect(text(html)).toContain("Z.M. #10023 Nerve block Now");
    expect(buttons(html)).toEqual([]);
    expect(html).not.toContain("<button type=\"button\" data-request-move");
    expect(html).not.toContain("/patient/");
    // The page says who can, by the rule the server holds, and that a request opens no chart.
    expect(text(html)).toContain(WHO_CAN_TAKE);
    expect(text(html)).toContain(TAKING_OPENS_THE_CHART);
  });

  test("the mission's lead or an admin: take it, give it to someone, close it, withdraw it", () => {
    const html = render([row()], { r1: about({ moves: ["take", "give_to", "close", "withdraw"] }) });
    expect(buttons(html)).toEqual(["take", "give_to", "close", "withdraw"]);
  });

  test("the buttons are the server's list and nothing else, whoever the row names", () => {
    // A row that names the reader as asker and holder, with an answer that lists no move: no button.
    const mine = row({ askedById: "me", heldById: "me", heldByName: "Made-up Me", heldSince: minutesAgo(1) });
    expect(buttons(render([mine], { r1: about() }))).toEqual([]);
    // And with no answer about the request at all: no button, no link.
    const bare = render([row()], {});
    expect(buttons(bare)).toEqual([]);
    expect(bare).not.toContain("/patient/");
  });

  test("the queue's files ask nobody's session, type or rights: only the server's answer", () => {
    for (const file of ["RequestsQueue.tsx", "RequestMoves.tsx", "RequestLine.tsx", join("..", "patient-chart", "anesthesia", "RequestCard.tsx")]) {
      const source = readFileSync(join(import.meta.dir, file), "utf8");
      const code = source
        .split("\n")
        .filter((line) => !line.trim().startsWith("//") && !line.trim().startsWith("*") && !line.trim().startsWith("/*"))
        .join("\n");
      expect({ file, asks: /useSession|useViewer|isAdmin|accountType|isClinician|mayTakeRequest|decideRequestMove|allowedRequestMoves|leadsMission|heldById\s*===|askedById\s*===/.test(code) }).toEqual({
        file,
        asks: false,
      });
    }
  });
});

describe("what a line says", () => {
  test("taken: who holds it, with a lead's label from the labels file, and Give it back for the holder", () => {
    const taken = row({ heldById: "h", heldByName: "Made-up Holder", heldSince: minutesAgo(2) });
    const html = render([taken], { r1: about({ moves: ["give_back", "close"], heldByLeads: ["anesthesia_lead"], askedByLeads: ["surgical_lead"], canOpenChart: true }) });
    expect(html).toContain('data-request-state="taken"');
    expect(text(html)).toContain("Taken by Made-up Holder");
    expect(text(html)).toContain("· 2 min ago");
    expect(text(html)).toContain(MISSION_ROLE_LABELS.anesthesia_lead.label);
    expect(text(html)).toContain(MISSION_ROLE_LABELS.surgical_lead.label);
    expect((html.match(/data-lead-label/g) ?? []).length).toBe(2);
    expect(buttons(html)).toEqual(["give_back", "close"]);
  });

  test("not taken after ten minutes: the plain words with the age, and the line is drawn like any other", () => {
    const passedUp = row({ id: "old", askedAt: minutesAgo(14), toldAgainAt: minutesAgo(4) });
    const fresh = row({ id: "new", askedAt: minutesAgo(1) });
    const html = render([passedUp, fresh], { old: about(), new: about() });
    expect(text(html)).toContain("Not taken, 14 min");
    const classes = [...html.matchAll(/<li class="([^"]*)"[^>]*data-request=/g)].map((m) => m[1]);
    expect(classes.length).toBe(2);
    expect(classes[0]).toBe(classes[1]);
    expect(html).not.toMatch(/animate-|blink|<audio|bg-red|text-red|bg-amber|text-amber|bg-destructive/);
  });

  test("now before later, the one asked first on top; a closed request is not in the queue", () => {
    const rows = [
      row({ id: "later", urgency: "later", wantedOn: "2027-01-04", askedAt: minutesAgo(600) }),
      row({ id: "now-new", askedAt: minutesAgo(1) }),
      row({ id: "closed", closedAt: minutesAgo(3), closeReason: "withdrawn" }),
      row({ id: "now-old", askedAt: minutesAgo(30) }),
    ];
    const html = render(rows, Object.fromEntries(rows.map((r) => [r.id, about()])));
    expect(lines(html)).toEqual(["now-old", "now-new", "later"]);
    expect(text(html)).toContain(`${REQUESTS_QUEUE_TITLE} (3)`);
    expect(text(html)).toContain("Later, Mon 4 Jan");
    // "Now" and "later" lines carry the same classes: only the words differ.
    const classes = [...html.matchAll(/<li class="([^"]*)"[^>]*data-request=/g)].map((m) => m[1]);
    expect(new Set(classes).size).toBe(1);
  });

  test("what was typed under Other is text: at most 80 characters, never markup", () => {
    const typed = `<img src=x onerror=alert(1)> ${"x".repeat(100)}`;
    const html = render([row({ reason: "other", reasonOther: typed })], { r1: about() });
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).not.toContain("x".repeat(60));
  });

  test("nothing of the patient but initials and record number", () => {
    const html = render([row()], { r1: about({ moves: ["take"] }) });
    const said = text(html);
    for (const word of ["Zed", "Madeup", "diagnos", "born", "years"]) expect(said.toLowerCase()).not.toContain(word.toLowerCase());
    expect(html).not.toContain(PATIENT);
  });

  test("a planned operation for the patient is said with its day", () => {
    const html = render([row()], { r1: about({ casePlannedOn: "2027-01-07" }) });
    expect(text(html)).toContain("A case is planned for Thu 7 Jan.");
  });

  test("a mission whose anesthesia is given by local staff says that no notice is sent", () => {
    const html = render([row({ recipientCount: 0 })], { r1: about({ localStaff: true }) });
    expect(text(html)).toContain(LOCAL_STAFF_NO_NOTICE);
    expect(render([row()], { r1: about() })).not.toContain("data-requests-local-staff");
  });

  test("the server's words for a refusal are shown on the line they belong to", () => {
    const html = render([row(), row({ id: "r2" })], { r1: about({ moves: ["take"] }), r2: about({ moves: ["take"] }) }, {
      problem: { id: "r2", message: "Made-up Holder already took this request." },
    });
    expect((html.match(/role="alert"/g) ?? []).length).toBe(1);
    expect(text(html)).toContain("Made-up Holder already took this request.");
  });

  test("the exact Beta words, and a title a screen reader finds", () => {
    const html = render([row()], { r1: about() });
    expect(html).toContain("Built from research. Not yet reviewed by an anesthesiologist.");
    expect(html).toContain("<h3");
  });

  test("no open request: nothing is drawn", () => {
    expect(render([], {})).toBe("");
    expect(render([row({ closedAt: minutesAgo(1), closeReason: "case_made" })], { r1: about() })).toBe("");
  });
});

describe("names for a screen reader", () => {
  test("each button says what it does and for whom; the chart link too", () => {
    const html = render([row()], { r1: about({ moves: ["take", "withdraw"], canOpenChart: true }) });
    expect(html).toContain(`aria-label="${REQUEST_MOVE_LABELS.take.replace("'", "&#x27;")}: request for Z.M."`);
    expect(html).toContain('aria-label="Withdraw: request for Z.M."');
    expect(html).toContain('aria-label="Open the chart: Z.M."');
  });

  test("while a move is sent every button of that request waits", () => {
    const html = renderToStaticMarkup(
      React.createElement(RequestMoveButtons, { moves: ["take", "withdraw"] as RequestAction[], busy: "take" as RequestAction, onMove: noop }),
    );
    expect((html.match(/disabled=""/g) ?? []).length).toBe(2);
  });
});

describe("Give it to", () => {
  const choices = (props: Partial<Parameters<typeof GiveToChoices>[0]>) =>
    renderToStaticMarkup(React.createElement(GiveToChoices, { people: null, picked: "", onPick: noop, ...props }));

  test("offers the people the server named, each with a name a screen reader says, leads labelled", () => {
    const html = choices({
      people: [
        { userId: "u1", name: "Made-up Lead", leads: ["anesthesia_lead"] },
        { userId: "u2", name: "Made-up Admin", leads: [] },
      ],
    });
    expect([...html.matchAll(/data-give-to-person="([^"]+)"/g)].map((m) => m[1])).toEqual(["u1", "u2"]);
    expect(html).toContain('for="give-to-u1"');
    expect(text(html)).toContain("Made-up Lead");
    expect(text(html)).toContain(MISSION_ROLE_LABELS.anesthesia_lead.label);
    expect((html.match(/data-lead-label/g) ?? []).length).toBe(1);
  });

  test("says so while loading, when nobody else could take it, and when the server refused", () => {
    expect(text(choices({ people: null }))).toContain(GIVE_TO_LOADING);
    expect(text(choices({ people: [] }))).toContain(NOBODY_ELSE_COULD_TAKE);
    const refused = choices({ people: [{ userId: "u1", name: "Made-up Lead", leads: [] }], picked: "u1", problem: "That person could not take this request." });
    expect(text(refused)).toContain("That person could not take this request.");
  });
});

describe("the block the Theatre list mounts", () => {
  function Mounted({ missionId }: { missionId: string | null }) {
    return React.createElement(React.Fragment, null, useRequestsQueue(missionId) ?? null);
  }
  const mounted = (features: string[], data: unknown) => {
    const client = new QueryClient();
    if (data) client.setQueryData(["anesthesia-requests", MISSION], data);
    return renderToStaticMarkup(
      React.createElement(
        QueryClientProvider,
        { client },
        React.createElement(OrgProvider, { profile: { ...DEFAULT_ORG_PROFILE, betaFeatures: features } }, React.createElement(Mounted, { missionId: MISSION })),
      ),
    );
  };
  const answer = { requests: [row()], about: { r1: about({ moves: ["take"] }) } };

  test("draws the queue when the server answered with an open request", () => {
    expect(mounted(["anesthesia_record"], answer)).toContain("data-requests-queue");
  });

  test("draws nothing with the Beta feature off, before an answer, and with no open request", () => {
    expect(mounted([], answer)).toBe("");
    expect(mounted(["anesthesia_record"], null)).toBe("");
    expect(mounted(["anesthesia_record"], { requests: [row({ closedAt: minutesAgo(1), closeReason: "withdrawn" })], about: { r1: about() } })).toBe("");
  });
});
