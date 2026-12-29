// apps/web/lib/demo/anesthesiaRequestSample.ts
//
// The one request for anesthesia a demo server starts with (anesthesia record, round 2, Phase
// 9): open, for "later", on a made-up patient of the Amman mission who has no case, so the
// Theatre list's "Asked for, no case yet" and the chart's card have something to show before a
// visitor asks for anything.
//
// It is a record of something nobody asked for, not an example to follow:
//   - The reason is one of the draft list's. A request names no drug, no dose and no plan, and
//     neither does this one.
//   - "Later" sends no notice, so the seed writes none and counts nobody as told.
//   - Nobody holds it. A visitor who may take it can; the reset puts it back as it was.
//   - Its time is set when the seed runs, so its age on the list grows through the day.
//
// The rows are written the way lib/anesthesia/requests.ts writes them (askForAnesthesia: the
// request and one line of history, "asked"), with seed ids, so a reset writes the same rows
// again. The request belongs to its patient: each visitor's copy of the patient has its own
// (lib/demo/spaces.ts). No imports from scripts/, no environment, no random ids (seed.test.ts).
import { addDays, todayIn } from "@firstline/shared/my-cases";
import type * as t from "@/db/schema";

/** How long before the seed ran the request was made. */
export const SAMPLE_REQUEST_ASKED_HOURS_AGO = 2;

/** Why it was asked: one of REQUEST_REASONS (a draft list). */
export const SAMPLE_REQUEST_REASON = "nerve_block" as const;

export interface AnesthesiaRequestSampleInput {
  /** seedIds() of the running seed: the same key gives the same id on every run. */
  id: (table: string, key: string) => string;
  /** A patient of the mission who has no case. */
  patientId: string;
  missionId: string;
  /** The seeded clinician who asked. */
  askedBy: { id: string; name: string };
  now: Date;
  /** The mission's time zone: "later" names the day after today there. */
  timeZone: string;
}

export interface AnesthesiaRequestSample {
  request: typeof t.anesthesiaRequests.$inferInsert;
  events: Array<typeof t.anesthesiaRequestEvents.$inferInsert>;
}

export function anesthesiaRequestSample(input: AnesthesiaRequestSampleInput): AnesthesiaRequestSample {
  const askedAt = new Date(input.now.getTime() - SAMPLE_REQUEST_ASKED_HOURS_AGO * 3_600_000);
  const requestId = input.id("anesthesia_requests", `${input.patientId}:open-later`);
  return {
    request: {
      id: requestId,
      patientId: input.patientId,
      missionId: input.missionId,
      scopeKey: input.missionId,
      reason: SAMPLE_REQUEST_REASON,
      reasonOther: null,
      urgency: "later",
      wantedOn: addDays(todayIn(input.timeZone, input.now), 1),
      askedById: input.askedBy.id,
      askedByName: input.askedBy.name,
      askedAt,
      heldById: null,
      heldByName: null,
      heldSince: null,
      toldAgainAt: null,
      closedAt: null,
      closedById: null,
      closedByName: null,
      closeReason: null,
      caseId: null,
      recipientCount: 0,
      createdAt: askedAt,
      updatedAt: askedAt,
    },
    events: [
      {
        id: input.id("anesthesia_request_events", `${requestId}:asked`),
        requestId,
        what: "asked",
        byId: input.askedBy.id,
        byName: input.askedBy.name,
        toId: null,
        toName: null,
        at: askedAt,
      },
    ],
  };
}
