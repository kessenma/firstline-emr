// apps/web/components/anesthesia-drugs/drugReportsApi.ts
//
// The calls of "Ask the clinic" on a mission's drugs sheet page (phase DR5), for the people who
// keep the sheet. Every answer is the server's: what can be done is what the route carries out.
// A refusal throws SheetApiError with the server's sentence and its status.
import {
  DRUG_REPORTS_PATH,
  type DrugReportEarlierView,
  type DrugReportMadeResponse,
  type DrugReportTakeResponse,
  type DrugReportsResponse,
} from "@/lib/anesthesia/drugReportSend";
import { SheetApiError } from "./drugSheetApi";

async function call<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: body ? "POST" : "GET",
      credentials: "same-origin",
      cache: "no-store",
      headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new SheetApiError("", 0, []);
  }
  const answer = (await response.json().catch(() => null)) as { error?: unknown; details?: unknown } | null;
  if (!response.ok) {
    const details = Array.isArray(answer?.details) ? answer.details.filter((d): d is string => typeof d === "string") : [];
    throw new SheetApiError(typeof answer?.error === "string" ? answer.error : "", response.status, details);
  }
  return answer as T;
}

const named = (missionId: string | null) => missionId ?? "org";

export function loadReports(missionId: string | null): Promise<DrugReportsResponse> {
  return call(`${DRUG_REPORTS_PATH}?missionId=${encodeURIComponent(named(missionId))}`);
}

export function loadEarlierSends(missionId: string | null, reportId: string): Promise<{ earlier: DrugReportEarlierView[] }> {
  return call(`${DRUG_REPORTS_PATH}?missionId=${encodeURIComponent(named(missionId))}&reportId=${encodeURIComponent(reportId)}`);
}

export function makeLink(missionId: string | null, input: { forName: string; forRole: string | null; days: number }): Promise<DrugReportMadeResponse> {
  return call(DRUG_REPORTS_PATH, { missionId: named(missionId), action: "make", ...input });
}

/** One line by its key, with the number typed again when the row's unit is another now; or every line. */
export function takeLines(missionId: string | null, reportId: string, which: { all: true } | { key: string; amount?: string }): Promise<DrugReportTakeResponse> {
  return call(DRUG_REPORTS_PATH, { missionId: named(missionId), action: "take", reportId, ...which });
}

export function closeReport(missionId: string | null, reportId: string, action: "set_aside" | "end"): Promise<DrugReportsResponse> {
  return call(DRUG_REPORTS_PATH, { missionId: named(missionId), action, reportId });
}
