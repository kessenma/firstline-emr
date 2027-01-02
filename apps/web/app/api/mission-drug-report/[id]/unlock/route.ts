// Docs: https://docs.firstline.care/patients/for-local-staff/
// app/api/mission-drug-report/[id]/unlock/route.ts
//
// The check in front of the page for local staff (docs/features/anesthesia/drugs-on-a-mission,
// phase DR5). Outside sign-in.
//
// POST { code }   the six-digit code the person was given. Passed: the page's list, and a
//                 short-lived proof for this one link as a cookie. Anything else: the one answer
//                 (lib/anesthesia/drugReportHttp.ts), or "wait".
//
// A POST, as the prescription pages' check is: a messaging app's link preview never posts, so a
// preview cannot use up a try or count as an open. The code travels in the body, never in an
// address.

import { NextRequest } from "next/server";
import { reportAnswer, reportFailure, reportRejected, reportWait, withReportProof } from "@/lib/anesthesia/drugReportHttp";
import { unlockDrugReport } from "@/lib/anesthesia/drugReports";
import { clientIpFrom } from "@/lib/rx-access-policy";

export const dynamic = "force-dynamic";

/** The body of a try holds a code and nothing else: anything longer is not read as one. */
const MAX_BODY = 200;

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const raw = await request.text();
    let code: unknown = null;
    if (raw.length <= MAX_BODY) {
      try {
        code = (JSON.parse(raw) as { code?: unknown } | null)?.code ?? null;
      } catch {
        code = null;
      }
    }
    const result = await unlockDrugReport({ linkId: id, code, ip: clientIpFrom(request.headers) });
    if (!result.ok) return result.reason === "wait" ? reportWait(result.retryAfterMs) : reportRejected();
    return withReportProof(reportAnswer(result.page), id, result.proof);
  } catch (error) {
    return reportFailure("unlock", error);
  }
}
