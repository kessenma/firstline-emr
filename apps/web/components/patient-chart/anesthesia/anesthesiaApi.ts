// apps/web/components/patient-chart/anesthesia/anesthesiaApi.ts
// The chart's calls to the anesthesia routes (docs/features/anesthesia/contract.md). The
// browser's session cookie signs them. A refusal comes back as a sentence a person can read.

import type {
  AnesthesiaAssessmentRow,
  AssessmentFormBody,
  CaseRecordResponse,
  CasesResponse,
  DrugListResponse,
  EntriesResponse,
  EntryWriteResponse,
  GivenInTheatreResponse,
  PatientClearanceResponse,
  TemplatesResponse,
} from "@firstline/shared/anesthesia";

export class AnesthesiaApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string | null,
  ) {
    super(message);
    this.name = "AnesthesiaApiError";
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { credentials: "include", cache: "no-store", ...init });
  const body = (await res.json().catch(() => null)) as { error?: string; code?: string; details?: string[] } | null;
  if (!res.ok) {
    const details = Array.isArray(body?.details) && body.details.length > 0 ? ` ${body.details.join(" ")}` : "";
    const message = body?.error && body.error !== "Invalid request" ? `${body.error}${details}` : details.trim() || `The server answered ${res.status}.`;
    throw new AnesthesiaApiError(message, res.status, body?.code ?? null);
  }
  return body as T;
}

const post = <T>(url: string, body: unknown) =>
  call<T>(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

const q = encodeURIComponent;

export const fetchCases = (patientId: string) => call<CasesResponse>(`/api/anesthesia/cases?patientId=${q(patientId)}`);

export const fetchCaseRecord = (caseId: string) => call<CaseRecordResponse>(`/api/anesthesia/cases/${q(caseId)}`);

export const fetchAssessments = (patientId: string) =>
  call<EntriesResponse<AnesthesiaAssessmentRow>>(`/api/anesthesia/assessments?patientId=${q(patientId)}`);

export const fetchTemplates = () => call<TemplatesResponse>("/api/anesthesia/templates");

/** The organization's drug list: which drugs it marked, for the Missing list of a case. */
export const fetchDrugList = () => call<DrugListResponse>("/api/anesthesia/drug-list");

export const saveAssessment = (body: AssessmentFormBody) =>
  post<EntryWriteResponse<AnesthesiaAssessmentRow>>("/api/anesthesia/assessments", body);

export const fetchClearance = (patientId: string) =>
  call<PatientClearanceResponse>(`/api/anesthesia/clearance?patientId=${q(patientId)}`);

export const saveTriageMark = (patientId: string, cleared: boolean) =>
  post<PatientClearanceResponse>("/api/anesthesia/clearance", { patientId, cleared });

/** What was given in theatre, for the chart's Medications. Refused while the feature is off. */
export const fetchGivenInTheatre = (patientId: string) =>
  call<GivenInTheatreResponse>(`/api/anesthesia/given?patientId=${q(patientId)}`);
