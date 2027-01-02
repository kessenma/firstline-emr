// apps/web/lib/anesthesia/drugReportHttp.ts
//
// The answers of the two routes outside sign-in of the page for local staff
// (docs/features/anesthesia/drugs-on-a-mission, phase DR5), and the proof's cookie.
//
// ONE answer for every failure before the check passes, and for every request after it that
// carries no proof for a link that works: the same status and the same body, whether the link is
// not there, the code was wrong, the link has ended or is locked, or the record is switched
// off. No answer says whether a link exists. Only "wait" says more, because the person has to
// be told. Nothing here, and nothing in the two routes, writes a link's id, a code or a
// request's address into a log or an error.
import { NextResponse, type NextRequest } from "next/server";
import { errorSummary } from "@/lib/errorSummary";
import { DRUG_REPORT_API_PREFIX } from "./drugReportSend";
import { DRUG_REPORT_PROOF_COOKIE, DRUG_REPORT_PROOF_SECONDS } from "./drugReportProof";

const NO_STORE = { "Cache-Control": "no-store" } as const;

/** The one answer. */
export const reportRejected = (): NextResponse => NextResponse.json({ error: "rejected" }, { status: 401, headers: NO_STORE });

/** Wait, then try again. With the time to wait where the link's own throttle gives one. */
export const reportWait = (retryAfterMs: number | null): NextResponse =>
  NextResponse.json(retryAfterMs === null ? { error: "throttled" } : { error: "throttled", retryAfterMs }, { status: 429, headers: NO_STORE });

/** A send outside the rule, after the check: refused whole, with no word about what was wrong and nothing of what was sent. */
export const reportRefused = (): NextResponse => NextResponse.json({ error: "refused" }, { status: 400, headers: NO_STORE });

export const reportAnswer = (body: unknown): NextResponse => NextResponse.json(body, { headers: NO_STORE });

/**
 * Hands the browser the proof of one link: httpOnly, same-site only, for half an hour, and sent
 * back to that one link's two routes and nowhere else (its path), so no signed-in route and no
 * other link's route ever sees it.
 */
export function withReportProof(response: NextResponse, linkId: string, proof: string): NextResponse {
  response.cookies.set(DRUG_REPORT_PROOF_COOKIE, proof, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: DRUG_REPORT_PROOF_SECONDS,
    path: `${DRUG_REPORT_API_PREFIX}${linkId}`,
  });
  return response;
}

/** The proof a request carries, if any. Whether it is one, and for which link, is the library's question. */
export function reportProofOf(request: NextRequest): string | null {
  return request.cookies.get(DRUG_REPORT_PROOF_COOKIE)?.value ?? null;
}

/** A failure inside a route: the kind of error only, then the one answer. */
export function reportFailure(label: string, error: unknown): NextResponse {
  console.error(`[mission-drug-report][${label}] failed:`, errorSummary(error));
  return reportRejected();
}
