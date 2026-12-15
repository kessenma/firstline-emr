// apps/web/components/adminDashboard/sections/data-exchange/dataExchangeApi.ts
// Browser client for the admin data exchange routes (shapes in lib/fhir/jobs/api.ts).

import type {
  ConfirmImportRequest,
  JobListResponse,
  JobResponse,
  JobView,
  PatientNamesResponse,
  PractitionerListResponse,
  PractitionerView,
} from "@/lib/fhir/jobs/api";

const BASE = "/api/admin/data-exchange";

/** An error from a route, with the HTTP status so the view can tell "signed out" apart. */
export class DataExchangeError extends Error {
  status: number;
  details: string[];
  constructor(message: string, status: number, details: string[] = []) {
    super(message);
    this.name = "DataExchangeError";
    this.status = status;
    this.details = details;
  }
}

/** Plain words for a failed request. The route's own message wins when it sent one. */
export function messageForStatus(status: number): string {
  if (status === 401) return "Your session ended. Sign in again.";
  if (status === 403) return "Only admins can do this.";
  if (status === 404) return "That run no longer exists.";
  if (status === 409) return "This run has moved on. The page now shows where it is.";
  if (status === 413) return "The file is too large.";
  return "Something went wrong. Try again.";
}

async function request<T>(path: string, init: RequestInit, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${BASE}${path}`, { ...init, headers, credentials: "same-origin" });
  if (!res.ok) {
    let body: { error?: string; details?: string[] } = {};
    try {
      body = await res.json();
    } catch {
      // not JSON; fall back to the status text below
    }
    throw new DataExchangeError(body.error || messageForStatus(res.status), res.status, body.details ?? []);
  }
  return (await res.json()) as T;
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const dataExchangeApi = {
  listJobs: (token?: string, limit = 20) =>
    request<JobListResponse>(`/jobs?limit=${limit}`, { method: "GET" }, token).then((r) => r.jobs),

  getJob: (id: string, token?: string) =>
    request<JobResponse>(`/jobs/${encodeURIComponent(id)}`, { method: "GET" }, token).then((r) => r.job),

  startExportAll: (token?: string) =>
    request<JobResponse>("/jobs", json({ kind: "export_all" }), token).then((r) => r.job),

  startImport: (file: File, missionId: string | null, token?: string) => {
    const form = new FormData();
    form.set("kind", "import_file");
    form.set("file", file);
    if (missionId) form.set("missionId", missionId);
    return request<JobResponse>("/jobs", { method: "POST", body: form }, token).then((r) => r.job);
  },

  step: (id: string, token?: string) =>
    request<JobResponse>(`/jobs/${encodeURIComponent(id)}/step`, { method: "POST" }, token).then((r) => r.job),

  confirm: (id: string, body: ConfirmImportRequest, token?: string) =>
    request<JobResponse>(`/jobs/${encodeURIComponent(id)}/confirm`, json(body), token).then((r) => r.job),

  undo: (id: string, token?: string) =>
    request<JobResponse>(`/jobs/${encodeURIComponent(id)}/undo`, { method: "POST" }, token).then((r) => r.job),

  cancel: (id: string, token?: string) =>
    request<JobResponse>(`/jobs/${encodeURIComponent(id)}/cancel`, { method: "POST" }, token).then((r) => r.job),

  /** "Leave for another admin": one notice to the other admins; the run keeps waiting. */
  handOver: (id: string, token?: string) =>
    request<{ job: JobView; notified: boolean }>(`/jobs/${encodeURIComponent(id)}/hand-over`, { method: "POST" }, token),

  /** Names of a send's patients (reopened from Past runs). A read; it writes no log row. */
  patientNames: (id: string, token?: string) =>
    request<PatientNamesResponse>(`/jobs/${encodeURIComponent(id)}/patient-names`, { method: "GET" }, token).then((r) => r.names),

  listPractitioners: (token?: string) =>
    request<PractitionerListResponse>("/practitioners", { method: "GET" }, token).then((r) => r.practitioners),
};

/** Link that answers with a fresh signed download for one exported resource type. */
export function exportFileHref(jobId: string, resourceType: string): string {
  return `${BASE}/jobs/${encodeURIComponent(jobId)}/files/${encodeURIComponent(resourceType)}`;
}

export type { JobView, PractitionerView };
