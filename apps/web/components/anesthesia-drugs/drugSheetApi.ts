// apps/web/components/anesthesia-drugs/drugSheetApi.ts
//
// The calls of a mission's drugs sheet page. Every answer is the server's: the page asks what
// the caller may do (`may`) and never works that out itself. A refusal throws SheetApiError
// with the server's sentence, its status and its code.
import {
  DRUG_NAMES_PATH,
  DRUG_SHEET_PATH,
  type DrugNamesResponse,
  type DrugSheetHistoryResponse,
  type DrugSheetResponse,
  type DrugSheetSaveInput,
  type DrugSheetSaveResponse,
} from "@firstline/shared/anesthesia";

export class SheetApiError extends Error {
  constructor(
    message: string,
    /** 0 when the server could not be reached at all. */
    readonly status: number,
    readonly details: string[],
  ) {
    super(message);
    this.name = "SheetApiError";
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
    throw new SheetApiError("", 0, []);
  }
  const body = (await response.json().catch(() => null)) as { error?: unknown; details?: unknown } | null;
  if (!response.ok) {
    const details = Array.isArray(body?.details) ? body.details.filter((d): d is string => typeof d === "string") : [];
    throw new SheetApiError(typeof body?.error === "string" ? body.error : "", response.status, details);
  }
  return body as T;
}

const named = (missionId: string | null) => missionId ?? "org";

export function loadSheet(missionId: string | null): Promise<DrugSheetResponse> {
  return call(`${DRUG_SHEET_PATH}?missionId=${encodeURIComponent(named(missionId))}`);
}

export function loadRowHistory(missionId: string | null, rowId: string): Promise<DrugSheetHistoryResponse> {
  return call(`${DRUG_SHEET_PATH}?missionId=${encodeURIComponent(named(missionId))}&rowId=${encodeURIComponent(rowId)}`);
}

/** A save as the page sends it: the parts are the body's own shape (the part's fields, typedAt, seen). */
export type SheetSaveBody = Pick<DrugSheetSaveInput, "rowId" | "add"> & {
  onSite?: Record<string, unknown>;
  needed?: Record<string, unknown>;
  rest?: Record<string, unknown>;
};

export function saveRow(missionId: string | null, body: SheetSaveBody): Promise<DrugSheetSaveResponse> {
  return call(DRUG_SHEET_PATH, { method: "PUT", body: JSON.stringify({ missionId: named(missionId), ...body }) });
}

export function addFromList(missionId: string | null): Promise<{ added: number; sheet: DrugSheetResponse }> {
  return call(DRUG_SHEET_PATH, { method: "POST", body: JSON.stringify({ missionId: named(missionId), fromDrugList: true }) });
}

/** The three lists of names to tick (phase DR4). A read: a name goes onto the sheet only through `saveRow`. */
export function loadDrugNames(missionId: string | null): Promise<DrugNamesResponse> {
  return call(`${DRUG_NAMES_PATH}?missionId=${encodeURIComponent(named(missionId))}`);
}
