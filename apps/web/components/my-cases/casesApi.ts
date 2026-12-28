// apps/web/components/my-cases/casesApi.ts
//
// The web's calls to /api/my-cases (docs/features/my-cases/contract.md, Routes). One function per
// route, typed with @firstline/shared/my-cases. A refusal throws MyCasesApiError with the
// server's sentence and code (and the conflicts of a refused Publish).

import type {
  AssignInput,
  AssignmentWriteResponse,
  CallAnswerResponse,
  CallGap,
  CallWriteResponse,
  CaseListResponse,
  CasePlanPatch,
  CaseSettingsInput,
  CaseSettingsResponse,
  CaseWriteResponse,
  CopySettingsInput,
  CopySettingsPreview,
  DayListResponse,
  DraftsResponse,
  DraftWriteResponse,
  ImportInput,
  ImportResponse,
  LocalStaffInput,
  MissionRoleInput,
  MyCasesErrorBody,
  MyCasesErrorCode,
  PlanCaseInput,
  PublishConflict,
  PublishInput,
  PublishResponse,
  SaveDraftInput,
  StartCaseInput,
} from "@firstline/shared/my-cases";

export class MyCasesApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: MyCasesErrorCode | null,
    readonly conflicts: PublishConflict[] = [],
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = "MyCasesApiError";
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH";

/** One call to a My cases route (also used by plannerApi.ts for the round 2 routes). */
export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    credentials: "include",
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (res.ok) return (await res.json()) as T;
  let parsed: Partial<MyCasesErrorBody> = {};
  try {
    parsed = (await res.json()) as Partial<MyCasesErrorBody>;
  } catch {
    // Not JSON (a proxy page, a crash): the status says enough.
  }
  const message =
    typeof parsed.error === "string" && parsed.error
      ? parsed.error
      : res.status === 401
        ? "Your session has ended. Sign in again."
        : "Something went wrong. Try again.";
  throw new MyCasesApiError(message, res.status, (parsed.code as MyCasesErrorCode) ?? null, parsed.conflicts ?? [], parsed.details ?? []);
}

export const q = (params: Record<string, string | number | boolean | null | undefined>): string => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
};

/** The mission key a route takes: a mission id, or `org` for the organization. */
const mission = (missionId: string | null) => missionId ?? "org";

// ─── Settings, roles, local staff, copy ─────────────────────────────────────────────────────

export const getSettings = (missionId: string | null) =>
  request<CaseSettingsResponse>("GET", `/api/my-cases/settings${q({ missionId: mission(missionId) })}`);

export const putSettings = (input: CaseSettingsInput) => request<CaseSettingsResponse>("PUT", `/api/my-cases/settings`, input);

export const setMissionRole = (input: MissionRoleInput) => request<CaseSettingsResponse>("POST", `/api/my-cases/roles`, input);

export const saveLocalStaff = (input: LocalStaffInput) => request<CaseSettingsResponse>("POST", `/api/my-cases/local-staff`, input);

export const previewCopy = (fromMissionId: string, toMissionId: string) =>
  request<CopySettingsPreview>("GET", `/api/my-cases/settings/copy${q({ fromMissionId, toMissionId })}`);

export const copySettings = (input: CopySettingsInput) => request<CaseSettingsResponse>("POST", `/api/my-cases/settings/copy`, input);

// ─── Cases ──────────────────────────────────────────────────────────────────────────────────

export const listCases = (p: { missionId: string | null; from?: string; to?: string }) =>
  request<CaseListResponse>("GET", `/api/my-cases/cases${q({ missionId: mission(p.missionId), from: p.from, to: p.to })}`);

export const listMyCases = (p: { from?: string; to?: string }) =>
  request<CaseListResponse>("GET", `/api/my-cases/cases${q({ mine: 1, from: p.from, to: p.to })}`);

export const planCase = (input: PlanCaseInput) => request<CaseWriteResponse>("POST", `/api/my-cases/cases`, input);

export const patchCase = (caseId: string, patch: CasePlanPatch) =>
  request<CaseWriteResponse>("PATCH", `/api/my-cases/cases/${caseId}`, patch);

export const cancelCaseLive = (caseId: string, reason: string) =>
  request<CaseWriteResponse>("POST", `/api/my-cases/cases/${caseId}/cancel`, { reason });

export const confirmCase = (caseId: string) => request<CaseWriteResponse>("POST", `/api/my-cases/cases/${caseId}/confirm`, {});

export const startCase = (caseId: string, input: StartCaseInput = {}) =>
  request<CaseWriteResponse>("POST", `/api/my-cases/cases/${caseId}/start`, input);

// ─── Assignments ────────────────────────────────────────────────────────────────────────────

export const assign = (caseId: string, input: AssignInput) =>
  request<AssignmentWriteResponse>("POST", `/api/my-cases/cases/${caseId}/assignments`, input);

export const removeAssignment = (assignmentId: string) =>
  request<AssignmentWriteResponse>("POST", `/api/my-cases/assignments/${assignmentId}/remove`, {});

// ─── Drafts and Publish ─────────────────────────────────────────────────────────────────────

export const listDrafts = (p: { missionId: string | null; from: string; to: string }) =>
  request<DraftsResponse>("GET", `/api/my-cases/drafts${q({ missionId: mission(p.missionId), from: p.from, to: p.to })}`);

export const saveDraft = (input: SaveDraftInput) => request<DraftWriteResponse>("PUT", `/api/my-cases/drafts`, input);

export const discardDraft = (missionId: string | null, day: string) =>
  request<{ discarded: boolean }>("POST", `/api/my-cases/drafts/discard`, { missionId, day });

export const publish = (input: PublishInput) => request<PublishResponse>("POST", `/api/my-cases/publish`, input);

// ─── Calls ──────────────────────────────────────────────────────────────────────────────────

export const sendCall = (caseId: string, gap: CallGap) => request<CallWriteResponse>("POST", `/api/my-cases/cases/${caseId}/calls`, { gap });

export const answerCall = (callId: string) => request<CallAnswerResponse>("POST", `/api/my-cases/calls/${callId}/answer`, {});

export const closeCall = (callId: string) => request<CallWriteResponse>("POST", `/api/my-cases/calls/${callId}/close`, {});

// ─── Import, day list, chat ─────────────────────────────────────────────────────────────────

export const importCases = (input: ImportInput) => request<ImportResponse>("POST", `/api/my-cases/import`, input);

export const getDayList = (missionId: string | null, day: string) =>
  request<DayListResponse>("GET", `/api/my-cases/day-list${q({ missionId: mission(missionId), day })}`);

export const postToChat = (missionId: string | null, day: string) =>
  request<{ posted: true; messageId: string }>("POST", `/api/my-cases/chat-post`, { missionId, day });
