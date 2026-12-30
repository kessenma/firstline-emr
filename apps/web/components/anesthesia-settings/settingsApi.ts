// apps/web/components/anesthesia-settings/settingsApi.ts
//
// The calls of a mission's Anesthesia settings page. Every answer is the server's: the page
// asks what the caller may do (`canEdit`) and never works that out itself. A refusal throws
// SettingsApiError with the server's sentence, its status and its code.
import type {
  AdminHeldFacts,
  ClearanceSettingResponse,
  DrugListResponse,
  LimitTableResponse,
  MissionAnesthesiaSettingsInput,
  MissionAnesthesiaSettingsResponse,
  MissionTeamResponse,
  TemplatesResponse,
} from "@firstline/shared/anesthesia";

export class SettingsApiError extends Error {
  constructor(
    message: string,
    /** 0 when the server could not be reached at all. */
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
    this.name = "SettingsApiError";
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    });
  } catch {
    throw new SettingsApiError("The server could not be reached.", 0, null);
  }
  const body = (await response.json().catch(() => null)) as { error?: unknown; message?: unknown; code?: unknown } | null;
  if (!response.ok) {
    const said = typeof body?.error === "string" ? body.error : typeof body?.message === "string" ? body.message : "Something went wrong.";
    throw new SettingsApiError(said, response.status, typeof body?.code === "string" ? body.code : null);
  }
  return body as T;
}

const mission = (missionId: string | null) => (missionId ? `?missionId=${encodeURIComponent(missionId)}` : "");

export function loadSettings(missionId: string | null): Promise<MissionAnesthesiaSettingsResponse> {
  return call(`/api/anesthesia/mission-settings${mission(missionId)}`);
}

export function saveSettings(missionId: string | null, input: MissionAnesthesiaSettingsInput): Promise<MissionAnesthesiaSettingsResponse> {
  return call("/api/anesthesia/mission-settings", { method: "PUT", body: JSON.stringify({ missionId: missionId ?? "org", ...input }) });
}

export function loadTeam(missionId: string | null): Promise<MissionTeamResponse> {
  return call(`/api/anesthesia-settings/team${mission(missionId)}`);
}

/** What the organization has set, from the record's own read routes. Nothing here can be changed from this page. */
export async function loadAdminHeld(): Promise<AdminHeldFacts> {
  const [drugs, templates, limit, clearance] = await Promise.all([
    call<DrugListResponse>("/api/anesthesia/drug-list"),
    call<TemplatesResponse>("/api/anesthesia/templates"),
    call<LimitTableResponse>("/api/anesthesia/limit-table"),
    call<ClearanceSettingResponse>("/api/anesthesia/clearance-setting"),
  ]);
  return {
    drugs: drugs.drugs.map((d) => ({ active: d.active })),
    templates: templates.templates.map((t) => ({ active: t.active })),
    limitTableId: limit.current?.tableId ?? null,
    clearanceRule: clearance.rule,
  };
}

/** A save the server refused because the caller may not make it (any more). */
export function isRefusal(error: unknown): error is SettingsApiError {
  return error instanceof SettingsApiError && (error.status === 403 || error.status === 404 || error.status === 401);
}
