// apps/web/lib/medgemma/holdRoute.ts
//
// The answers of /api/medgemma/hold (docs/features/medgemma, Builds and the model), apart from
// Next so they can be tested:
//
//   POST   { minutes?, reason? }  200 { held: true, until }     start (or move) the hold, 30 min at most
//   DELETE                        200 { held: false }            end it
//   GET                           200 { held, until, running, idle, lastRequestEndedAt }
//   400 { error }   a body it can't take          401 { error }  wrong or missing token
//   404             no MEDGEMMA_HOLD_TOKEN set    429 { error }  too many wrong tokens from here
//
// No patient data goes in or out: minutes, a short reason, times and two yes/no answers.
import { readHoldRequest, type MedGemmaHoldRequest } from "@firstline/shared/medgemma";
import { holdRateLimited, holdTokenConfigured, holdTokenMatches, recordHoldFailure } from "./hold";

export interface HoldStatusAnswer {
  held: boolean;
  until: string | null;
  /** A batch is running now. */
  running: boolean;
  /** Nothing in flight and the last request ended long enough ago for the model to sleep. */
  idle: boolean;
  lastRequestEndedAt: string | null;
}

export interface HoldRouteDeps {
  configured: string | undefined;
  now: () => Date;
  start: (req: MedGemmaHoldRequest) => Promise<Date>;
  end: () => Promise<void>;
  status: () => Promise<HoldStatusAnswer>;
}

export interface HoldCall {
  method: "GET" | "POST" | "DELETE";
  authorization: string | null;
  /** The caller's address, for the limit on wrong tokens. */
  client: string;
  body: unknown;
}

export type HoldRouteAnswer = { status: number; body: unknown };

export async function answerHold(call: HoldCall, deps: HoldRouteDeps): Promise<HoldRouteAnswer> {
  if (!holdTokenConfigured(deps.configured)) return { status: 404, body: null };
  const now = deps.now().getTime();
  if (holdRateLimited(call.client, now)) return { status: 429, body: { error: "Too many wrong tokens. Try again in 15 minutes." } };
  if (!holdTokenMatches(call.authorization, deps.configured)) {
    recordHoldFailure(call.client, now);
    return { status: 401, body: { error: "Unauthorized" } };
  }
  if (call.method === "GET") return { status: 200, body: await deps.status() };
  if (call.method === "DELETE") {
    await deps.end();
    return { status: 200, body: { held: false } };
  }
  const req = readHoldRequest(call.body);
  if (!req.ok) return { status: 400, body: { error: req.error } };
  const until = await deps.start(req.value);
  return { status: 200, body: { held: true, until: until.toISOString() } };
}
