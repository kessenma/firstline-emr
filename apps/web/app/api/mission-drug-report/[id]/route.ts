// Docs: https://docs.firstline.care/patients/for-local-staff/
// app/api/mission-drug-report/[id]/route.ts
//
// The page for local staff after its check (docs/features/anesthesia/drugs-on-a-mission, phase
// DR5). Outside sign-in: the caller is a browser that holds the short-lived proof of this one
// link (set by ./unlock). Without it, or once the link no longer works, both methods give the
// one answer (lib/anesthesia/drugReportHttp.ts).
//
// GET    the page's list again (a reload): the organization's name, the mission's name, who
//        asks, and the sheet's drug names, strengths and count units. Nothing else.
// POST   a report. Checked whole on the server (lib/anesthesia/drugReportSend.ts); a send
//        outside the rule is refused and nothing of it is stored. It writes this link's own row
//        and never a row of the sheet.

import { NextRequest } from "next/server";
import { reportAnswer, reportFailure, reportProofOf, reportRefused, reportRejected } from "@/lib/anesthesia/drugReportHttp";
import { openDrugReportPage, sendDrugReport } from "@/lib/anesthesia/drugReports";
import { clientIpFrom } from "@/lib/rx-access-policy";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const page = await openDrugReportPage({ linkId: id, proof: reportProofOf(request) });
    return page ? reportAnswer(page) : reportRejected();
  } catch (error) {
    return reportFailure("read", error);
  }
}

export async function POST(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await props.params;
    const raw = await request.text();
    const sent = await sendDrugReport({ linkId: id, proof: reportProofOf(request), raw, ip: clientIpFrom(request.headers) });
    if (sent.ok) return reportAnswer({ ok: true });
    return sent.reason === "refused" ? reportRefused() : reportRejected();
  } catch (error) {
    return reportFailure("send", error);
  }
}
